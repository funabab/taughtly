import { DurableObject } from 'cloudflare:workers';
import { D1SqlDatabase } from '@taughtly/adapters/cloudflare';
import { verifyApprover, verifyForgeInvocation } from '@taughtly/adapters/forge';
import { SqlApprovalStore, SqlRunCoordinator } from '@taughtly/adapters/sql';
import {
  type ApprovalResponse,
  createApprovalRequestSchema,
  type RunErrorCode,
  type RunRecord,
  type RunResponse,
  type RunView,
  runResultSchema,
  startRunRequestSchema,
  TERMINAL_STATUSES,
} from '@taughtly/contracts';
import type { SubmitMode } from '@taughtly/execution-engine';
import {
  APPROVAL_TTL_MS,
  approvalHash,
  contractHash,
  type FieldValues,
  planChange,
  type SkillContract,
  validateFields,
} from '@taughtly/skill-schema';
import { FORGE_UI_ORIGIN } from '../capture/handler.js';
import { flushOutbox } from './jobs.js';
import { type ProofLink, proofLinkFor } from './proofs.js';

const MAX_BODY_BYTES = 64 * 1024;
const RUN_DEADLINE_MS = 10 * 60_000;

export interface RunPayload {
  skill: SkillContract;
  inputs: Record<string, string | number | boolean>;
  /** Missing on runs from before ADR 0016, which were all `read`. */
  submit?: SubmitMode;
  /** For `submit`: the approval this run used. */
  approvalId?: string;
}

/** Origins of our own practice sites, where a write skill's test may really submit (ADR 0016). */
export function isPracticeSkill(env: Pick<Env, 'PRACTICE_ORIGINS'>, skill: SkillContract): boolean {
  const practice = (env.PRACTICE_ORIGINS ?? '').split(/[\s,]+/).filter(Boolean);
  return skill.allowed_origins.every((origin) => practice.includes(origin));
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
  const before = finished ? await proofLinkFor(env, origin, ref, 'before') : null;
  return {
    httpStatus: 200,
    body: { ok: true, duplicate: false, run: toView(run, proof, before) },
  };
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
  const { skill, inputs, actor_account_id, idempotency_key, contract_hash, purpose, trigger } =
    parsed.data;
  // Hash what was sent, so schema defaults added while parsing cannot change it.
  if ((await contractHash((body as { skill: unknown }).skill)) !== contract_hash) {
    return refuse(400, 'CONTRACT_INVALID', 'The skill does not match its contract hash.');
  }
  const typed = validateFields(skill.input_schema, inputs);
  if (!typed.ok) return refuse(400, 'INPUT_INVALID', typed.problems.join('; '));

  let submit: SubmitMode = 'read';
  const approvals = new SqlApprovalStore(new D1SqlDatabase(env.DB));
  let approval: { id: string; hash: string } | null = null;
  if (skill.effect === 'write') {
    // Whatever else the request says, nothing unattended may change data (ADR 0016).
    if (trigger === 'schedule' || trigger === 'automation') {
      return refuse(
        403,
        'ACCESS_DENIED',
        'Schedules and Jira Automation can never run a skill that changes data.',
      );
    }
    submit = purpose === 'test' && !isPracticeSkill(env, skill) ? 'dry_run' : 'submit';
    if (submit === 'submit') {
      const checked = await checkApproval(
        approvals,
        tenantId,
        parsed.data.approval_id,
        skill,
        contract_hash,
        typed.values,
        actor_account_id,
      );
      if ('refusal' in checked) return checked.refusal;
      approval = checked;
    }
  }

  const coordinator = new SqlRunCoordinator(new D1SqlDatabase(env.DB));
  const payload: RunPayload = {
    skill,
    inputs: typed.values,
    ...(skill.effect === 'write' ? { submit } : {}),
    ...(approval ? { approvalId: approval.id } : {}),
  };
  const accepted = await coordinator.accept({
    tenantId,
    principalId: actor_account_id,
    skillId: skill.skill_id,
    skillVersion: skill.version_id,
    operation: 'run',
    idempotencyKey: idempotency_key,
    requestHash: await contractHash({
      contract_hash,
      inputs: typed.values,
      ...(skill.effect === 'write' ? { purpose, approval_id: approval?.id ?? null } : {}),
    }),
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
  if (approval) {
    const run = accepted.run;
    const bound =
      (await approvals.use(tenantId, approval.id, approval.hash, run.runId)) ||
      (accepted.kind === 'existing' &&
        (await approvals.get(tenantId, approval.id))?.runId === run.runId);
    if (!bound) {
      // Another run took the approval first. This one must never act on it.
      if (accepted.kind === 'created') await coordinator.requestCancel(run);
      return refuse(409, 'APPROVAL_INVALID', 'This approval was already used. Nothing was run.');
    }
  }
  // The run is already durable. If this send is lost, the scheduled job sends it again.
  ctx.waitUntil(flushOutbox(env, coordinator));
  const duplicate = accepted.kind === 'existing';
  return {
    httpStatus: duplicate ? 200 : 202,
    body: { ok: true, duplicate, run: toView(accepted.run) },
  };
}

/**
 * An approval counts only for exactly this change: the same contract version, inputs, planned page,
 * fields, button and request, and the same person, within 15 minutes, once.
 */
async function checkApproval(
  approvals: SqlApprovalStore,
  tenantId: string,
  approvalId: string | undefined,
  skill: SkillContract,
  hash: string,
  inputs: FieldValues,
  actor: string,
): Promise<{ id: string; hash: string } | { refusal: ApiResult }> {
  if (!approvalId) {
    return {
      refusal: refuse(
        403,
        'APPROVAL_REQUIRED',
        'This skill changes data. A person must approve this exact change in Jira first.',
      ),
    };
  }
  const stored = await approvals.get(tenantId, approvalId);
  const invalid = (message: string) => ({ refusal: refuse(403, 'APPROVAL_INVALID', message) });
  if (!stored) return invalid('No such approval. Nothing was run.');
  if (stored.runId) return invalid('This approval was already used. Nothing was run.');
  if (stored.expired) {
    return {
      refusal: refuse(
        403,
        'APPROVAL_EXPIRED',
        'This approval is older than 15 minutes. Ask for the change again. Nothing was run.',
      ),
    };
  }
  const expected = await approvalHash({
    contractHash: hash,
    versionId: skill.version_id,
    inputs,
    plan: planChange(skill, inputs),
    approverAccountId: actor,
  });
  if (expected !== stored.approvalHash || stored.approverAccountId !== actor) {
    return invalid(
      'This approval was given for a different change: other values, page, request or person. Nothing was run.',
    );
  }
  return { id: approvalId, hash: expected };
}

/**
 * POST /v1/approvals, from the Taughtly page in Jira (ADR 0016). `approver` comes from a token that
 * names the signed-in person; nothing in the body can choose who approves or for which tenant.
 */
export async function createApproval(
  env: Env,
  approver: { tenantId: string; accountId: string },
  body: unknown,
): Promise<{ httpStatus: number; body: ApprovalResponse }> {
  const fail = (httpStatus: number, code: RunErrorCode, message: string) => ({
    httpStatus,
    body: { ok: false as const, error: { code, message } },
  });
  const parsed = createApprovalRequestSchema.safeParse(body);
  if (!parsed.success) return fail(400, 'CONTRACT_INVALID', 'The change could not be read.');
  const { skill, contract_hash, inputs } = parsed.data;
  if ((await contractHash((body as { skill: unknown }).skill)) !== contract_hash) {
    return fail(400, 'CONTRACT_INVALID', 'The skill does not match its contract hash.');
  }
  const plan = planChange(skill, {});
  if (!plan)
    return fail(400, 'CONTRACT_INVALID', 'This skill only reads, so it needs no approval.');
  const typed = validateFields(skill.input_schema, inputs);
  if (!typed.ok) return fail(400, 'INPUT_INVALID', typed.problems.join('; '));
  const exact = planChange(skill, typed.values);
  const approvalId = crypto.randomUUID();
  const hash = await approvalHash({
    contractHash: contract_hash,
    versionId: skill.version_id,
    inputs: typed.values,
    plan: exact,
    approverAccountId: approver.accountId,
  });
  const stored = await new SqlApprovalStore(new D1SqlDatabase(env.DB)).create({
    tenantId: approver.tenantId,
    approvalId,
    approvalHash: hash,
    approverAccountId: approver.accountId,
    skillId: skill.skill_id,
    versionId: skill.version_id,
    contractHash: contract_hash,
    planJson: JSON.stringify(exact),
    ttlMs: APPROVAL_TTL_MS,
  });
  console.log(JSON.stringify({ event: 'change_approved', approvalId, skillId: skill.skill_id }));
  return {
    httpStatus: 201,
    body: {
      ok: true,
      approval: {
        approval_id: approvalId,
        approver_account_id: approver.accountId,
        approved_at: new Date(stored.createdAt).toISOString(),
        expires_at: new Date(stored.expiresAt).toISOString(),
        approval_hash: hash,
      },
    },
  };
}

/** Serves POST /v1/approvals to the Jira page, which calls it directly with `requestRemote`. */
export async function handleApprovals(request: Request, env: Env): Promise<Response> {
  const origin = request.headers.get('origin');
  const cors: Record<string, string> =
    origin && FORGE_UI_ORIGIN.test(origin)
      ? {
          'access-control-allow-origin': origin,
          'access-control-allow-methods': 'POST',
          'access-control-allow-headers': 'authorization, content-type',
          'access-control-max-age': '600',
          vary: 'origin',
        }
      : {};
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  const headers = { ...cors, 'cache-control': 'no-store' };
  if (request.method !== 'POST') return new Response('Not found', { status: 404, headers });
  const approver = await verifyApprover(request.headers.get('authorization'), {
    appId: env.FORGE_APP_ID,
    developmentJwks: env.DEVELOPMENT_JWKS,
  });
  if (!approver) {
    // Not 401: Forge keeps that status for its own token errors.
    const body: ApprovalResponse = {
      ok: false,
      error: {
        code: 'ACCESS_DENIED',
        message: 'Only a signed-in person in the Taughtly page in Jira can approve a change.',
      },
    };
    return Response.json(body, { status: 403, headers });
  }
  const result = await env.RUN_STARTER.getByName(approver.tenantId).approve(
    approver,
    await readBody(request),
  );
  return Response.json(result.body, { status: result.httpStatus, headers });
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

  approve(approver: { tenantId: string; accountId: string }, text: string) {
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      // Left undefined, so validation reports it.
    }
    return createApproval(this.env, approver, body);
  }
}

function toView(
  run: RunRecord,
  proof: ProofLink | null = null,
  before: ProofLink | null = null,
): RunView {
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
    proof_before: before,
    created_at: new Date(run.createdAt).toISOString(),
    updated_at: new Date(run.updatedAt).toISOString(),
  };
}
