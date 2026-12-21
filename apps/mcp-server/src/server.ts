// External MCP server (V08 gate, SF-49): standard Streamable HTTP transport
// on a Cloudflare Worker, generic discovery/detail/execute tools plus
// dynamic per-skill tools built from registry records on every request, so
// publishing or retiring a skill changes tools/list without a redeploy.
//
// Skill execution is intentionally not implemented in this spike: execute
// paths validate authorization and inputs, then return a typed
// "not_available" result. They never fabricate a completed run.
//
// Auth: a bearer gate resolves the token against the grant store, and the
// per-request server factory re-resolves the grant again, so revocation and
// expiry apply to the very next call. Tool handlers never log tokens, tool
// inputs, or authorization headers.

import {
  createMcpHandler,
  fromJsonSchema,
  McpServer,
  type McpServerFactory,
  OAuthError,
  OAuthErrorCode,
  type OAuthTokenVerifier,
  requireBearerAuth,
} from '@modelcontextprotocol/server';
import type {
  AccessGrant,
  AccessTokenStorePort,
  Clock,
  Health,
  JsonSchema,
  SkillRecord,
  SkillRegistryPort,
  SkillSummary,
} from '@taughtly/contracts';
import {
  discoverSkillsInputSchema,
  dynamicSkillToolName,
  executeSkillInputSchema,
  getSkillDetailsInputSchema,
  grantPermitsAction,
  grantPermitsSkill,
} from '@taughtly/contracts';
import { z } from 'zod';
import { authenticateAccessToken, resolveUsableGrant } from './auth.js';

export interface McpServerDeps {
  registry: SkillRegistryPort;
  tokenStore: AccessTokenStorePort;
  clock: Clock;
  logger?: (entry: Record<string, unknown>) => void;
}

export interface McpApp {
  fetch(request: Request): Promise<Response>;
}

type LogFn = (entry: Record<string, unknown>) => void;

const defaultLogger: LogFn = (entry) => {
  console.log(JSON.stringify(entry));
};

function okResult(structuredContent: Record<string, unknown>) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(structuredContent) }],
    structuredContent,
  };
}

function errorResult(structuredContent: Record<string, unknown>) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(structuredContent) }],
    structuredContent,
    isError: true,
  };
}

function forbidden(message: string, skillId?: string) {
  return errorResult({
    ok: false,
    code: 'forbidden',
    message,
    ...(skillId === undefined ? {} : { skillId }),
    nextAction: 'Ask the workspace owner to grant this action to your client.',
  });
}

function notFound(skillId: string) {
  // One envelope for missing, other-tenant and ungranted skills so callers
  // cannot probe for records they may not see (SF-14).
  return errorResult({
    ok: false,
    code: 'not_found',
    message: 'Skill not found or not available to this client.',
    skillId,
  });
}

function validationError(fields: string[], skillId?: string) {
  return errorResult({
    ok: false,
    code: 'validation_error',
    message: 'Inputs did not match the skill input schema.',
    fields,
    ...(skillId === undefined ? {} : { skillId }),
  });
}

function executionNotAvailable(record: SkillRecord) {
  return errorResult({
    ok: false,
    code: 'execution_not_available',
    status: 'not_available',
    message:
      'Skill execution is not built yet. This spike proves discovery, scoped access and dynamic tools only; no run was started.',
    skillId: record.skillId,
    versionId: record.versionId,
    nextAction:
      'Do not treat this as a completed run. Retry only after the execution engine ships.',
  });
}

function requiredInputsOf(record: SkillRecord): string[] {
  const required = record.inputSchema['required'];
  if (!Array.isArray(required)) {
    return [];
  }
  return required.filter((entry): entry is string => typeof entry === 'string');
}

function summarize(record: SkillRecord, matchReason: string): SkillSummary {
  return {
    skillId: record.skillId,
    versionId: record.versionId,
    title: record.title,
    description: record.description,
    effect: record.effect,
    requiredInputs: requiredInputsOf(record),
    testStatus: record.testStatus,
    matchReason,
  };
}

function latestPerSkill(records: SkillRecord[]): SkillRecord[] {
  const bySkill = new Map<string, SkillRecord>();
  for (const record of records) {
    bySkill.set(record.skillId, record);
  }
  return [...bySkill.values()];
}

function isObjectJsonSchema(schema: JsonSchema): boolean {
  return schema['type'] === 'object';
}

interface StandardValidateResult {
  issues?: { path?: unknown }[];
}

/** Validate skill inputs against a JSON Schema; returns field paths only. */
async function validateSkillInputs(inputs: unknown, schema: JsonSchema): Promise<string[]> {
  const standard = fromJsonSchema(schema)['~standard'] as {
    validate: (value: unknown) => Promise<StandardValidateResult> | StandardValidateResult;
  };
  const result = await standard.validate(inputs);
  if (result.issues === undefined || result.issues.length === 0) {
    return [];
  }
  return result.issues.map((issue) => fieldPathOf(issue.path));
}

function fieldPathOf(path: unknown): string {
  if (!Array.isArray(path) || path.length === 0) {
    return 'inputs';
  }
  const segments = path.map((segment) => {
    if (typeof segment === 'string' || typeof segment === 'number') {
      return String(segment);
    }
    if (segment !== null && typeof segment === 'object' && 'key' in segment) {
      return String((segment as { key: unknown }).key);
    }
    return 'field';
  });
  return segments.join('.');
}

export function createMcpApp(deps: McpServerDeps): McpApp {
  const log: LogFn = deps.logger ?? defaultLogger;

  const verifier: OAuthTokenVerifier = {
    async verifyAccessToken(token: string) {
      const auth = await authenticateAccessToken(token, deps.tokenStore, deps.clock);
      if (!auth.ok) {
        log({ event: 'mcp.auth_denied', reason: auth.reason });
        throw new OAuthError(OAuthErrorCode.InvalidToken, 'Invalid access token');
      }
      return {
        token,
        clientId: auth.grant.tokenId,
        scopes: [...auth.grant.actions],
        expiresAt: auth.grant.expiresAt,
      };
    },
  };
  const gate = requireBearerAuth({ verifier });

  const factory: McpServerFactory = async (ctx) => {
    const server = new McpServer(
      { name: 'taughtly-mcp', version: '0.1.0' },
      {
        instructions:
          'Taughtly skills granted to this client. Use discover_skills and get_skill_details to inspect them. execute_skill and the per-skill tools currently return a typed not_available status because skill execution is not built yet; never report them as completed runs.',
      },
    );

    const grant =
      ctx.authInfo === undefined
        ? null
        : await resolveUsableGrant(ctx.authInfo.clientId, deps.tokenStore, deps.clock);
    if (grant === null) {
      log({ event: 'mcp.factory_denied' });
      return server;
    }

    const records = await deps.registry.listSkills(grant.tenantId);
    const permitted = latestPerSkill(
      records.filter((record) => grantPermitsSkill(grant, record.skillId)),
    );

    const contextAllows = (ctxClientId: string | undefined): boolean =>
      ctxClientId === grant.tokenId;

    server.registerTool(
      'discover_skills',
      {
        title: 'Discover skills',
        description:
          'List skills this client is granted, optionally filtered by intent. Returns eligible version IDs, safe summaries, effects and required inputs.',
        inputSchema: discoverSkillsInputSchema,
        annotations: {
          readOnlyHint: true,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: false,
        },
      },
      async (args, toolCtx) => {
        if (!contextAllows(toolCtx.http?.authInfo?.clientId)) {
          return forbidden('Request context does not match the authenticated grant.');
        }
        if (!grantPermitsAction(grant, 'discover_skills')) {
          log({
            event: 'mcp.tool_denied',
            tool: 'discover_skills',
            code: 'forbidden',
            clientId: grant.clientId,
          });
          return forbidden('This client is not granted the discover_skills action.');
        }
        const offset = parseCursor(args.cursor);
        if (offset === null) {
          return validationError(['cursor']);
        }
        const limit = args.limit ?? 20;
        const needle = args.intent?.toLowerCase();
        const filtered =
          needle === undefined
            ? permitted
            : permitted.filter((record) =>
                [record.title, record.description, record.skillId, ...record.tags]
                  .join(' ')
                  .toLowerCase()
                  .includes(needle),
              );
        const matchReason =
          needle === undefined ? 'Granted skill' : 'Granted skill matching intent';
        const page = filtered.slice(offset, offset + limit);
        const nextOffset = offset + limit;
        return okResult({
          ok: true,
          skills: page.map((record) => summarize(record, matchReason)),
          ...(nextOffset < filtered.length ? { nextCursor: String(nextOffset) } : {}),
          ambiguity: needle !== undefined && filtered.length > 1,
        });
      },
    );

    server.registerTool(
      'get_skill_details',
      {
        title: 'Get skill details',
        description:
          'Return the authorized immutable contract summary for one skill version: schemas, effect, test freshness and tags. Contains no secrets.',
        inputSchema: getSkillDetailsInputSchema,
        annotations: {
          readOnlyHint: true,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: false,
        },
      },
      async (args, toolCtx) => {
        if (!contextAllows(toolCtx.http?.authInfo?.clientId)) {
          return forbidden('Request context does not match the authenticated grant.', args.skillId);
        }
        if (!grantPermitsAction(grant, 'get_skill_details')) {
          log({
            event: 'mcp.tool_denied',
            tool: 'get_skill_details',
            code: 'forbidden',
            clientId: grant.clientId,
          });
          return forbidden(
            'This client is not granted the get_skill_details action.',
            args.skillId,
          );
        }
        const record = await deps.registry.getSkill(grant.tenantId, args.skillId, args.versionId);
        if (record === null || !grantPermitsSkill(grant, record.skillId)) {
          return notFound(args.skillId);
        }
        return okResult({
          ok: true,
          skill: {
            skillId: record.skillId,
            versionId: record.versionId,
            title: record.title,
            description: record.description,
            effect: record.effect,
            inputSchema: record.inputSchema,
            outputSchema: record.outputSchema,
            testStatus: record.testStatus,
            tags: record.tags,
            ...(record.contractHash === undefined ? {} : { contractHash: record.contractHash }),
          },
        });
      },
    );

    server.registerTool(
      'execute_skill',
      {
        title: 'Execute skill',
        description:
          'Validate inputs for a granted skill and start a run. Currently returns a typed not_available status because skill execution is not built yet (V08 spike).',
        inputSchema: executeSkillInputSchema,
        annotations: {
          readOnlyHint: false,
          destructiveHint: false,
          idempotentHint: false,
          openWorldHint: false,
        },
      },
      async (args, toolCtx) => {
        if (!contextAllows(toolCtx.http?.authInfo?.clientId)) {
          return forbidden('Request context does not match the authenticated grant.', args.skillId);
        }
        if (!grantPermitsAction(grant, 'execute_skill')) {
          log({
            event: 'mcp.tool_denied',
            tool: 'execute_skill',
            code: 'forbidden',
            clientId: grant.clientId,
          });
          return forbidden('This client is not granted the execute_skill action.', args.skillId);
        }
        const record = await deps.registry.getSkill(grant.tenantId, args.skillId, args.versionId);
        if (record === null || !grantPermitsSkill(grant, record.skillId)) {
          return notFound(args.skillId);
        }
        const fields = await validateSkillInputs(args.inputs, record.inputSchema);
        if (fields.length > 0) {
          return validationError(fields, args.skillId);
        }
        log({
          event: 'mcp.execute_not_available',
          skillId: record.skillId,
          versionId: record.versionId,
          clientId: grant.clientId,
        });
        return executionNotAvailable(record);
      },
    );

    if (grantPermitsAction(grant, 'execute_skill')) {
      for (const record of permitted) {
        registerDynamicSkillTool(deps, log, grant, record, server);
      }
    }

    return server;
  };

  const handler = createMcpHandler(factory, {
    legacy: 'stateless',
    onerror: (error) => {
      log({ event: 'mcp.handler_error', name: error.name });
    },
    // SDK diagnostics are silenced: its messages are unnecessary here and
    // must never become a channel for request data into logs.
    logger: {
      debug: () => undefined,
      warn: () => undefined,
    },
  });

  return {
    async fetch(request: Request): Promise<Response> {
      const pathname = new URL(request.url).pathname;
      if (pathname === '/health') {
        return Response.json({ service: 'mcp-server', status: 'ok' } satisfies Health);
      }
      if (pathname !== '/mcp') {
        return new Response('Not found', { status: 404 });
      }
      const auth = await gate(request);
      if (auth instanceof Response) {
        return auth;
      }
      return handler.fetch(request, { authInfo: auth });
    },
  };
}

function parseCursor(cursor: string | undefined): number | null {
  if (cursor === undefined) {
    return 0;
  }
  const parsed = Number.parseInt(cursor, 10);
  if (!Number.isInteger(parsed) || parsed < 0 || String(parsed) !== cursor.trim()) {
    return null;
  }
  return parsed;
}

function registerDynamicSkillTool(
  deps: McpServerDeps,
  log: LogFn,
  grant: AccessGrant,
  snapshot: SkillRecord,
  server: McpServer,
): void {
  const objectSchema = isObjectJsonSchema(snapshot.inputSchema);
  const inputSchema = objectSchema
    ? fromJsonSchema(snapshot.inputSchema)
    : z.strictObject({ inputs: z.record(z.string(), z.unknown()) });
  const toolName = dynamicSkillToolName(snapshot.skillId);

  server.registerTool(
    toolName,
    {
      title: snapshot.title,
      description: `${snapshot.description} Taughtly skill ${snapshot.skillId} version ${snapshot.versionId}, effect ${snapshot.effect}. Execution is not built yet; this tool validates inputs and returns not_available.`,
      inputSchema,
      annotations: {
        readOnlyHint: snapshot.effect === 'read_only',
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    async (args, toolCtx) => {
      if (toolCtx.http?.authInfo?.clientId !== grant.tokenId) {
        return forbidden(
          'Request context does not match the authenticated grant.',
          snapshot.skillId,
        );
      }
      if (!grantPermitsAction(grant, 'execute_skill')) {
        return forbidden('This client is not granted the execute_skill action.', snapshot.skillId);
      }
      // Re-resolve the active version at call time so version changes and
      // revocations are honored instead of trusting the listing snapshot.
      const record = await deps.registry.getSkill(grant.tenantId, snapshot.skillId);
      if (record === null || !grantPermitsSkill(grant, record.skillId)) {
        return notFound(snapshot.skillId);
      }
      const inputs = isObjectJsonSchema(record.inputSchema)
        ? args
        : (args as { inputs?: unknown }).inputs;
      const fields = await validateSkillInputs(inputs, record.inputSchema);
      if (fields.length > 0) {
        return validationError(fields, snapshot.skillId);
      }
      log({
        event: 'mcp.execute_not_available',
        tool: toolName,
        skillId: record.skillId,
        versionId: record.versionId,
        clientId: grant.clientId,
      });
      return executionNotAvailable(record);
    },
  );
}
