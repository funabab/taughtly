import { healthSchema, type SkillRecord } from '@taughtly/contracts';
import { describe, expect, test, vi } from 'vitest';
import { authenticateAccessToken, InMemoryAccessTokenStore } from './auth.js';
import {
  DEVELOPMENT_FIXTURE_SKILLS,
  DEVELOPMENT_TOKENS,
  FIXTURE_TENANT_ID,
  InMemorySkillRegistry,
} from './fixture.js';
import { sha256Hex } from './hash.js';
import app from './index.js';
import { createMcpApp, type McpApp } from './server.js';

const OTHER_TENANT_ID = 'tenant-other';

const otherTenantSkill: SkillRecord = {
  tenantId: OTHER_TENANT_ID,
  skillId: 'invoice-lookup',
  versionId: 'v1',
  title: 'Invoice lookup',
  description: 'Look up an invoice by number in the other tenant.',
  effect: 'read_only',
  inputSchema: {
    type: 'object',
    required: ['invoice_id'],
    additionalProperties: false,
    properties: { invoice_id: { type: 'string', minLength: 1 } },
  },
  outputSchema: { type: 'object', required: ['invoice_id', 'status'], properties: {} },
  testStatus: 'passed',
  tags: ['invoices'],
};

interface Harness {
  app: McpApp;
  registry: InMemorySkillRegistry;
  store: InMemoryAccessTokenStore;
  clockState: { now: number };
  logs: Record<string, unknown>[];
  fullToken: string;
  fullTokenId: string;
  readOnlyToken: string;
  narrowToken: string;
  otherTenantToken: string;
}

const ALL_ACTIONS = ['discover_skills', 'get_skill_details', 'execute_skill'] as const;

async function makeHarness(): Promise<Harness> {
  const clockState = { now: 1_800_000_000 };
  const clock = () => clockState.now;
  const registry = new InMemorySkillRegistry([...DEVELOPMENT_FIXTURE_SKILLS, otherTenantSkill]);
  const store = new InMemoryAccessTokenStore();
  const logs: Record<string, unknown>[] = [];
  const mcpApp = createMcpApp({
    registry,
    tokenStore: store,
    clock,
    logger: (entry) => {
      logs.push(entry);
    },
  });
  const full = await store.issue({
    tenantId: FIXTURE_TENANT_ID,
    clientId: 'test-full',
    skillIds: ['supplier-order-status', 'expense-report-summary'],
    actions: [...ALL_ACTIONS],
    expiresAt: clockState.now + 3600,
  });
  const readOnly = await store.issue({
    tenantId: FIXTURE_TENANT_ID,
    clientId: 'test-readonly',
    skillIds: ['supplier-order-status', 'expense-report-summary'],
    actions: ['discover_skills', 'get_skill_details'],
    expiresAt: clockState.now + 3600,
  });
  const narrow = await store.issue({
    tenantId: FIXTURE_TENANT_ID,
    clientId: 'test-narrow',
    skillIds: ['supplier-order-status'],
    actions: [...ALL_ACTIONS],
    expiresAt: clockState.now + 3600,
  });
  const other = await store.issue({
    tenantId: OTHER_TENANT_ID,
    clientId: 'test-other',
    skillIds: ['invoice-lookup'],
    actions: [...ALL_ACTIONS],
    expiresAt: clockState.now + 3600,
  });
  return {
    app: mcpApp,
    registry,
    store,
    clockState,
    logs,
    fullToken: full.token,
    fullTokenId: full.grant.tokenId,
    readOnlyToken: readOnly.token,
    narrowToken: narrow.token,
    otherTenantToken: other.token,
  };
}

let nextId = 0;

// biome-ignore lint/suspicious/noExplicitAny: test helpers treat JSON-RPC payloads as untyped JSON
type AnyJson = any;

interface RpcReply {
  status: number;
  text: string;
  json: AnyJson;
}

async function rpc(mcpApp: McpApp, token: string | null, body: unknown): Promise<RpcReply> {
  const response = await mcpApp.fetch(
    new Request('http://localhost/mcp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        'MCP-Protocol-Version': '2025-06-18',
        ...(token === null ? {} : { Authorization: `Bearer ${token}` }),
      },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
  );
  const text = await response.text();
  return { status: response.status, text, json: parseRpcBody(text) };
}

function parseRpcBody(text: string): AnyJson {
  if (text.trim().length === 0) {
    return null;
  }
  try {
    return JSON.parse(text);
  } catch {
    // SSE framing: use the last data frame.
    const frames = text
      .split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice('data:'.length).trim());
    const last = frames[frames.length - 1];
    return last === undefined ? null : JSON.parse(last);
  }
}

async function initClient(mcpApp: McpApp, token: string): Promise<void> {
  const init = await rpc(mcpApp, token, {
    jsonrpc: '2.0',
    id: ++nextId,
    method: 'initialize',
    params: {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'vitest', version: '0' },
    },
  });
  expect(init.status).toBe(200);
  expect(init.json.result?.serverInfo?.name).toBe('taughtly-mcp');
  await rpc(mcpApp, token, { jsonrpc: '2.0', method: 'notifications/initialized' });
}

async function listToolNames(mcpApp: McpApp, token: string): Promise<string[]> {
  const reply = await rpc(mcpApp, token, {
    jsonrpc: '2.0',
    id: ++nextId,
    method: 'tools/list',
    params: {},
  });
  expect(reply.status).toBe(200);
  const tools = reply.json.result?.tools ?? [];
  return tools.map((tool: { name: string }) => tool.name);
}

interface ToolCallReply {
  status: number;
  result: AnyJson;
  error: AnyJson;
  structured: AnyJson;
}

async function callTool(
  mcpApp: McpApp,
  token: string,
  name: string,
  args?: Record<string, unknown>,
): Promise<ToolCallReply> {
  const reply = await rpc(mcpApp, token, {
    jsonrpc: '2.0',
    id: ++nextId,
    method: 'tools/call',
    params: { name, arguments: args ?? {} },
  });
  const result = reply.json?.result;
  const structured =
    result?.structuredContent ??
    (typeof result?.content?.[0]?.text === 'string'
      ? safeParse(result.content[0].text)
      : undefined);
  return { status: reply.status, result, error: reply.json?.error, structured };
}

function safeParse(text: string): AnyJson {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

test('reports health and rejects unknown paths', async () => {
  const healthResponse = await app.fetch(new Request('http://localhost/health'), {});
  expect(healthSchema.parse(await healthResponse.json())).toEqual({
    service: 'mcp-server',
    status: 'ok',
  });
  const otherResponse = await app.fetch(new Request('http://localhost/other'), {});
  expect(otherResponse.status).toBe(404);
});

test('accepts the public fixture tokens only when the dev flag is set', async () => {
  const request = () =>
    new Request('http://localhost/mcp', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${DEVELOPMENT_TOKENS.demoFullAccess}`,
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
  expect((await app.fetch(request(), {})).status).toBe(401);
  expect((await app.fetch(request(), { MCP_DEV_FIXTURE: 'false' })).status).toBe(401);
  expect((await app.fetch(request(), { MCP_DEV_FIXTURE: 'true' })).status).toBe(200);
});

describe('external MCP server (V08)', () => {
  test('lists generic and dynamic tools for a fully granted client', async () => {
    const h = await makeHarness();
    await initClient(h.app, h.fullToken);
    const names = await listToolNames(h.app, h.fullToken);
    expect(names).toEqual(
      expect.arrayContaining([
        'discover_skills',
        'get_skill_details',
        'execute_skill',
        'skill__supplier-order-status',
        'skill__expense-report-summary',
      ]),
    );
    expect(names).toHaveLength(5);
  });

  test('tool listing changes when registry records change, without redeploy', async () => {
    const h = await makeHarness();
    const issued = await h.store.issue({
      tenantId: FIXTURE_TENANT_ID,
      clientId: 'test-dynamic',
      skillIds: ['supplier-order-status', 'expense-report-summary', 'new-skill'],
      actions: [...ALL_ACTIONS],
      expiresAt: h.clockState.now + 3600,
    });
    await initClient(h.app, issued.token);
    expect(await listToolNames(h.app, issued.token)).not.toContain('skill__new-skill');

    h.registry.addRecord({
      tenantId: FIXTURE_TENANT_ID,
      skillId: 'new-skill',
      versionId: 'v1',
      title: 'New skill',
      description: 'Added at runtime by the test.',
      effect: 'read_only',
      inputSchema: {
        type: 'object',
        required: ['code'],
        additionalProperties: false,
        properties: { code: { type: 'string' } },
      },
      outputSchema: { type: 'object', properties: {} },
      testStatus: 'untested',
      tags: [],
    });
    expect(await listToolNames(h.app, issued.token)).toContain('skill__new-skill');

    h.registry.removeSkill(FIXTURE_TENANT_ID, 'expense-report-summary');
    expect(await listToolNames(h.app, issued.token)).not.toContain('skill__expense-report-summary');

    h.registry.removeSkill(FIXTURE_TENANT_ID, 'new-skill');
    expect(await listToolNames(h.app, issued.token)).not.toContain('skill__new-skill');
  });

  test('denies missing and unknown tokens', async () => {
    const h = await makeHarness();
    const missing = await rpc(h.app, null, {
      jsonrpc: '2.0',
      id: ++nextId,
      method: 'tools/list',
      params: {},
    });
    expect(missing.status).toBe(401);

    const unknown = await rpc(h.app, 'tkn_does-not-exist', {
      jsonrpc: '2.0',
      id: ++nextId,
      method: 'tools/list',
      params: {},
    });
    expect(unknown.status).toBe(401);
    expect(unknown.json?.error).toBe('invalid_token');

    const auth = await authenticateAccessToken(
      'tkn_does-not-exist',
      h.store,
      () => h.clockState.now,
    );
    expect(auth).toEqual({ ok: false, reason: 'unknown_token' });
    const noToken = await authenticateAccessToken(null, h.store, () => h.clockState.now);
    expect(noToken).toEqual({ ok: false, reason: 'missing_token' });
  });

  test('denies cross-tenant access and hides other-tenant skills', async () => {
    const h = await makeHarness();
    await initClient(h.app, h.otherTenantToken);
    const names = await listToolNames(h.app, h.otherTenantToken);
    expect(names).toContain('skill__invoice-lookup');
    expect(names).not.toContain('skill__supplier-order-status');
    expect(names).not.toContain('skill__expense-report-summary');

    const details = await callTool(h.app, h.otherTenantToken, 'get_skill_details', {
      skillId: 'supplier-order-status',
    });
    expect(details.structured?.ok).toBe(false);
    expect(details.structured?.code).toBe('not_found');

    const execute = await callTool(h.app, h.otherTenantToken, 'execute_skill', {
      skillId: 'supplier-order-status',
      inputs: { order_id: 'X-1' },
    });
    expect(execute.structured?.ok).toBe(false);
    expect(execute.structured?.code).toBe('not_found');

    const discovery = await callTool(h.app, h.otherTenantToken, 'discover_skills', {});
    const skillIds = (discovery.structured?.skills ?? []).map(
      (s: { skillId: string }) => s.skillId,
    );
    expect(skillIds).toEqual(['invoice-lookup']);
  });

  test('denies actions outside the grant scope', async () => {
    const h = await makeHarness();
    await initClient(h.app, h.readOnlyToken);
    const names = await listToolNames(h.app, h.readOnlyToken);
    expect(names).toContain('discover_skills');
    expect(names).not.toContain('skill__supplier-order-status');
    expect(names).not.toContain('skill__expense-report-summary');

    const execute = await callTool(h.app, h.readOnlyToken, 'execute_skill', {
      skillId: 'supplier-order-status',
      inputs: { order_id: 'X-1' },
    });
    expect(execute.result?.isError ?? execute.error !== undefined).toBeTruthy();
    expect(execute.structured?.code).toBe('forbidden');
  });

  test('denies skills outside the grant skill list', async () => {
    const h = await makeHarness();
    await initClient(h.app, h.narrowToken);
    const names = await listToolNames(h.app, h.narrowToken);
    expect(names).toContain('skill__supplier-order-status');
    expect(names).not.toContain('skill__expense-report-summary');

    const details = await callTool(h.app, h.narrowToken, 'get_skill_details', {
      skillId: 'expense-report-summary',
    });
    expect(details.structured?.ok).toBe(false);
    expect(details.structured?.code).toBe('not_found');

    const discovery = await callTool(h.app, h.narrowToken, 'discover_skills', {});
    const skillIds = (discovery.structured?.skills ?? []).map(
      (s: { skillId: string }) => s.skillId,
    );
    expect(skillIds).toEqual(['supplier-order-status']);
  });

  test('denies expired tokens on the next call', async () => {
    const h = await makeHarness();
    const expiring = await h.store.issue({
      tenantId: FIXTURE_TENANT_ID,
      clientId: 'test-expiring',
      skillIds: ['supplier-order-status'],
      actions: [...ALL_ACTIONS],
      expiresAt: h.clockState.now + 10,
    });
    await initClient(h.app, expiring.token);
    expect(await listToolNames(h.app, expiring.token)).toContain('discover_skills');

    h.clockState.now += 11;
    const reply = await rpc(h.app, expiring.token, {
      jsonrpc: '2.0',
      id: ++nextId,
      method: 'tools/list',
      params: {},
    });
    expect(reply.status).toBe(401);

    const auth = await authenticateAccessToken(expiring.token, h.store, () => h.clockState.now);
    expect(auth).toEqual({ ok: false, reason: 'expired_token' });
  });

  test('denies revoked tokens on the next call (rechecked every call)', async () => {
    const h = await makeHarness();
    await initClient(h.app, h.fullToken);
    expect(await listToolNames(h.app, h.fullToken)).toContain('discover_skills');

    await h.store.revoke(h.fullTokenId, h.clockState.now);

    const reply = await rpc(h.app, h.fullToken, {
      jsonrpc: '2.0',
      id: ++nextId,
      method: 'tools/call',
      params: { name: 'discover_skills', arguments: {} },
    });
    expect(reply.status).toBe(401);

    const auth = await authenticateAccessToken(h.fullToken, h.store, () => h.clockState.now);
    expect(auth).toEqual({ ok: false, reason: 'revoked_token' });
  });

  test('rejects malformed tool inputs', async () => {
    const h = await makeHarness();
    await initClient(h.app, h.fullToken);

    const missingSkillId = await callTool(h.app, h.fullToken, 'execute_skill', {
      inputs: { order_id: 'X-1' },
    });
    expect(missingSkillId.result?.isError).toBe(true);

    const emptySkillId = await callTool(h.app, h.fullToken, 'get_skill_details', { skillId: '' });
    expect(emptySkillId.result?.isError).toBe(true);

    const wrongType = await callTool(h.app, h.fullToken, 'execute_skill', {
      skillId: 'supplier-order-status',
      inputs: { order_id: 123 },
    });
    expect(wrongType.structured?.ok).toBe(false);
    expect(wrongType.structured?.code).toBe('validation_error');

    const missingRequired = await callTool(h.app, h.fullToken, 'execute_skill', {
      skillId: 'supplier-order-status',
      inputs: {},
    });
    expect(missingRequired.structured?.code).toBe('validation_error');

    const dynamicBad = await callTool(h.app, h.fullToken, 'skill__supplier-order-status', {});
    expect(dynamicBad.result?.isError).toBe(true);

    const badCursor = await callTool(h.app, h.fullToken, 'discover_skills', { cursor: 'abc' });
    expect(badCursor.structured?.code).toBe('validation_error');
    expect(badCursor.structured?.fields).toEqual(['cursor']);

    const malformedJson = await rpc(h.app, h.fullToken, '{not json');
    expect(malformedJson.status).toBeGreaterThanOrEqual(400);
    expect(malformedJson.status).toBeLessThan(500);
  });

  test('execute returns a typed not_available status and never fakes a run', async () => {
    const h = await makeHarness();
    await initClient(h.app, h.fullToken);

    const generic = await callTool(h.app, h.fullToken, 'execute_skill', {
      skillId: 'supplier-order-status',
      inputs: { order_id: 'X-1' },
    });
    expect(generic.result?.isError).toBe(true);
    expect(generic.structured?.ok).toBe(false);
    expect(generic.structured?.code).toBe('execution_not_available');
    expect(generic.structured?.status).toBe('not_available');
    expect(generic.structured?.runId).toBeUndefined();

    const dynamic = await callTool(h.app, h.fullToken, 'skill__supplier-order-status', {
      order_id: 'X-1',
    });
    expect(dynamic.structured?.status).toBe('not_available');
    expect(dynamic.structured?.code).toBe('execution_not_available');
  });

  test('discovery filters by intent and reports ambiguity', async () => {
    const h = await makeHarness();
    await initClient(h.app, h.fullToken);

    const expense = await callTool(h.app, h.fullToken, 'discover_skills', { intent: 'expense' });
    const expenseIds = (expense.structured?.skills ?? []).map(
      (s: { skillId: string }) => s.skillId,
    );
    expect(expenseIds).toEqual(['expense-report-summary']);
    expect(expense.structured?.ambiguity).toBe(false);

    const broad = await callTool(h.app, h.fullToken, 'discover_skills', { intent: 'e' });
    expect(broad.structured?.skills).toHaveLength(2);
    expect(broad.structured?.ambiguity).toBe(true);
  });

  test('details return schemas without secrets', async () => {
    const h = await makeHarness();
    await initClient(h.app, h.fullToken);
    const details = await callTool(h.app, h.fullToken, 'get_skill_details', {
      skillId: 'supplier-order-status',
    });
    expect(details.structured?.ok).toBe(true);
    expect(details.structured?.skill?.versionId).toBe('v3');
    expect(details.structured?.skill?.effect).toBe('read_only');
    expect(details.structured?.skill?.inputSchema?.required).toEqual(['order_id']);
  });

  test('never leaks access tokens into responses or logs', async () => {
    const h = await makeHarness();
    const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      await initClient(h.app, h.fullToken);
      const bodies: string[] = [];
      bodies.push((await listToolNames(h.app, h.fullToken)).join(','));
      const discovery = await callTool(h.app, h.fullToken, 'discover_skills', {});
      bodies.push(JSON.stringify(discovery.structured ?? {}));
      const details = await callTool(h.app, h.fullToken, 'get_skill_details', {
        skillId: 'supplier-order-status',
      });
      bodies.push(JSON.stringify(details.structured ?? {}));
      const denied = await callTool(h.app, h.otherTenantToken, 'get_skill_details', {
        skillId: 'supplier-order-status',
      });
      bodies.push(JSON.stringify(denied.structured ?? {}));

      const haystacks = [
        ...bodies,
        JSON.stringify(h.logs),
        JSON.stringify(consoleSpy.mock.calls),
        JSON.stringify(consoleErrorSpy.mock.calls),
      ];
      const tokenHash = await sha256Hex(h.fullToken);
      const otherHash = await sha256Hex(h.otherTenantToken);
      for (const haystack of haystacks) {
        expect(haystack).not.toContain(h.fullToken);
        expect(haystack).not.toContain(h.otherTenantToken);
        expect(haystack).not.toContain(tokenHash);
        expect(haystack).not.toContain(otherHash);
        expect(haystack).not.toContain('tkn_');
      }
    } finally {
      consoleSpy.mockRestore();
      consoleErrorSpy.mockRestore();
    }
  });
});
