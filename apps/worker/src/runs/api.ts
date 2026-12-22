import { DurableObject } from 'cloudflare:workers';
import { D1SqlDatabase } from '@taughtly/adapters/cloudflare';
import { verifyForgeInvocation } from '@taughtly/adapters/forge';
import { SqlRunCoordinator } from '@taughtly/adapters/sql';
import {
  type RunErrorCode,
  type RunRecord,
  type RunResponse,
  type RunView,
  runResultSchema,
  startRunRequestSchema,
  TERMINAL_STATUSES,
} from '@taughtly/contracts';
import { contractHash, type SkillContract, validateFields } from '@taughtly/skill-schema';
import { flushOutbox } from './jobs.js';
import { type ProofLink, proofLinkFor } from './proofs.js';

const MAX_BODY_BYTES = 64 * 1024;
const RUN_DEADLINE_MS = 10 * 60_000;

export interface RunPayload {
  skill: SkillContract;
  inputs: Record<string, string | number | boolean>;
}

interface RunFailure {
  code: RunErrorCode;
  message: string;
}

interface ApiResult {
  httpStatus: number;
  body: { ok: true; duplicate: boolean; run: RunView } | { ok: false; error: RunFailure };
}

/** The Forge entry point. Other callers need their own way to prove a tenant before the same calls. */
export async function handleRuns(request: Request, env: Env): Promise<Response> {
  const result = await route(request, env);
  const body: RunResponse = { request_id: crypto.randomUUID(), ...result.body };
  return Response.json(body, {
    status: result.httpStatus,
    headers: { 'cache-control': 'no-store' },
  });
}

async function route(request: Request, env: Env): Promise<ApiResult> {
  const identity = await verifyForgeInvocation(request.headers.get('authorization'), {
    appId: env.FORGE_APP_ID,
    developmentJwks: env.DEVELOPMENT_JWKS,
  });
  if (!identity) return refuse(401, 'UNAUTHENTICATED', 'A valid Forge token is required.');

  const { pathname } = new URL(request.url);
  const runId = /^\/v1\/runs\/([0-9a-f-]{36})$/.exec(pathname)?.[1];
  if (runId && request.method === 'GET') {
    return readRun(env, identity.tenantId, runId, new URL(request.url).origin);
  }
  if (pathname === '/v1/runs' && request.method === 'POST') {
    // Checking a contract takes more than the 10 ms of CPU a Free plan Worker call gets.
    return env.RUN_STARTER.getByName(identity.tenantId).start(
      identity.tenantId,
      await readBody(request),
    );
  }
  return refuse(404, 'RUN_NOT_FOUND', 'No such endpoint.');
}

/**
 * `tenantId` must come from verified credentials, never from the request body. `origin` is this
 * Worker's public address, for the proof link.
 */
export async function readRun(
  env: Env,
  tenantId: string,
  runId: string,
  origin: string,
): Promise<ApiResult> {
  const ref = { tenantId, runId };
  const run = await new SqlRunCoordinator(new D1SqlDatabase(env.DB)).get(ref);
  if (!run) return refuse(404, 'RUN_NOT_FOUND', 'No such run.');
  // The picture is saved before the run finishes, so an unfinished run has none to show yet.
  const finished = (TERMINAL_STATUSES as readonly string[]).includes(run.status);
  const proof = finished ? await proofLinkFor(env, origin, ref) : null;
  return { httpStatus: 200, body: { ok: true, duplicate: false, run: toView(run, proof) } };
}

/** `tenantId` must come from verified credentials, never from the request body. */
export async function startRun(
  env: Env,
  ctx: Pick<ExecutionContext, 'waitUntil'>,
  tenantId: string,
  body: unknown,
): Promise<ApiResult> {
  const parsed = startRunRequestSchema.safeParse(body);
  if (!parsed.success) {
    const inSkill = parsed.error.issues.some((issue) => issue.path[0] === 'skill');
    const problems = parsed.error.issues
      .slice(0, 5)
      .map((issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`);
    return refuse(400, inSkill ? 'CONTRACT_INVALID' : 'INPUT_INVALID', problems.join('; '));
  }
  const { skill, inputs, actor_account_id, idempotency_key, contract_hash } = parsed.data;
  // Hash what was sent, so schema defaults added while parsing cannot change it.
  if ((await contractHash((body as { skill: unknown }).skill)) !== contract_hash) {
    return refuse(400, 'CONTRACT_INVALID', 'The skill does not match its contract hash.');
  }
  const typed = validateFields(skill.input_schema, inputs);
  if (!typed.ok) return refuse(400, 'INPUT_INVALID', typed.problems.join('; '));

  const coordinator = new SqlRunCoordinator(new D1SqlDatabase(env.DB));
  const payload: RunPayload = { skill, inputs: typed.values };
  const accepted = await coordinator.accept({
    tenantId,
    principalId: actor_account_id,
    skillId: skill.skill_id,
    skillVersion: skill.version_id,
    operation: 'run',
    idempotencyKey: idempotency_key,
    requestHash: await contractHash({ contract_hash, inputs: typed.values }),
    contractHash: contract_hash,
    payload,
    deadlineMs: RUN_DEADLINE_MS,
  });
  if (accepted.kind === 'quota') {
    return refuse(429, 'QUOTA', 'Too many unfinished runs. Wait for one to finish.');
  }
  if (accepted.kind === 'conflict') {
    return refuse(409, 'IDEMPOTENCY_CONFLICT', 'This key was used for a different request.');
  }
  // The run is already durable. If this send is lost, the scheduled job sends it again.
  ctx.waitUntil(flushOutbox(env, coordinator));
  const duplicate = accepted.kind === 'existing';
  return {
    httpStatus: duplicate ? 200 : 202,
    body: { ok: true, duplicate, run: toView(accepted.run) },
  };
}

function refuse(httpStatus: number, code: RunErrorCode, message: string): ApiResult {
  return { httpStatus, body: { ok: false, error: { code, message } } };
}

/** Returns nothing for a body that is too large. */
async function readBody(request: Request): Promise<string> {
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) return '';
  const text = await request.text();
  return text.length > MAX_BODY_BYTES ? '' : text;
}

/** Runs `startRun` with a Durable Object's CPU limit. Keeps no state of its own. */
export class RunStarter extends DurableObject<Env> {
  start(tenantId: string, text: string): Promise<ApiResult> {
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      // Left undefined, so validation reports it.
    }
    return startRun(this.env, this.ctx, tenantId, body);
  }
}

function toView(run: RunRecord, proof: ProofLink | null = null): RunView {
  const finished = (TERMINAL_STATUSES as readonly string[]).includes(run.status);
  const succeeded = run.status === 'succeeded';
  const failure = run.output as RunFailure | null;
  return {
    run_id: run.runId,
    skill_id: run.skillId,
    version_id: run.skillVersion,
    contract_hash: run.contractHash,
    status: run.status,
    finished,
    result: succeeded ? runResultSchema.parse(run.output) : null,
    error:
      finished && !succeeded
        ? {
            code: (run.errorCode ?? 'INTERNAL') as RunErrorCode,
            message: failure?.message ?? 'The run ended without a verified result.',
          }
        : null,
    proof,
    created_at: new Date(run.createdAt).toISOString(),
    updated_at: new Date(run.updatedAt).toISOString(),
  };
}
