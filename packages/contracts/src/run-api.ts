import { oc } from '@orpc/contract';
import { MAX_ROWS, skillContractSchema } from '@taughtly/skill-schema';
import { z } from 'zod';

/**
 * Run API: POST /v1/runs starts a run, GET /v1/runs/{run_id} reads it.
 *
 * Every request carries `Authorization: Bearer <Forge Invocation Token>`. The tenant is the
 * installation in the verified token. Callers never send a tenant.
 */

export const startRunRequestSchema = z.strictObject({
  /** The full immutable published version. Forge owns the registry, so the runtime never looks it up. */
  skill: skillContractSchema,
  /** `contractHash(skill)` recorded at publication. A mismatch is refused. */
  contract_hash: z.string().regex(/^[0-9a-f]{64}$/),
  inputs: z.record(z.string(), z.unknown()),
  /** Same key and same request returns the original run. Same key, different request is a conflict. */
  idempotency_key: z.string().min(8).max(200),
  /** Atlassian account the app acted for. Recorded for audit; it grants nothing by itself. */
  actor_account_id: z.string().min(1).max(128),
  /**
   * `test`: a write skill only dry-runs up to its submit, except on a practice site (ADR 0016).
   * `use`: a published skill doing its job.
   */
  purpose: z.enum(['test', 'use']).default('use'),
  /**
   * What started the run. A write skill is refused for `schedule` and `automation`, whatever else the
   * request says (ADR 0016).
   */
  trigger: z.enum(['person', 'agent', 'schedule', 'automation']).default('person'),
  /** For a write skill that submits: the approval a person gave in Jira for exactly this run. */
  approval_id: z.uuid().optional(),
});
export type StartRunRequest = z.input<typeof startRunRequestSchema>;

/** Only `succeeded` means the result was verified. */
export const runStatusSchema = z.enum([
  'queued',
  'running',
  'waiting_input',
  'waiting_auth',
  'waiting_approval',
  'waiting_human',
  'succeeded',
  'partially_succeeded',
  'needs_review',
  'failed',
  'timed_out',
  'canceled',
]);

export const runErrorCodeSchema = z.enum([
  // Request refused, no run created.
  'UNAUTHENTICATED',
  'ACCESS_DENIED',
  'INPUT_INVALID',
  'CONTRACT_INVALID',
  'IDEMPOTENCY_CONFLICT',
  'QUOTA',
  /** A write skill needs a person's approval of this exact change in Jira, and has none. */
  'APPROVAL_REQUIRED',
  /** The approval is older than 15 minutes. */
  'APPROVAL_EXPIRED',
  /** The approval was used already, or was given for different values, page, request or person. */
  'APPROVAL_INVALID',
  'RUN_NOT_FOUND',
  // Run ended without a verified result.
  'DOMAIN_BLOCKED',
  'AUTH_REQUIRED',
  /** The skill signs in with a stored login that no longer exists, for example after an admin deleted it. */
  'LOGIN_MISSING',
  /** The site turned the stored login down. */
  'SIGN_IN_REFUSED',
  /** The site asked for a two-factor code, "remember me" or single sign-on. A person must sign in. */
  'NEEDS_PERSON',
  'SELECTOR_CHANGED',
  /** The skill asks for something this control cannot do. */
  'UNSUPPORTED_OPERATION',
  /** The page tried to send a request that could change data during a read-only skill. */
  'EFFECT_BLOCKED',
  /** The page, a value or the form's target differed from the approved change, so nothing was sent. */
  'EFFECT_MISMATCH',
  'OUTPUT_INVALID',
  'ASSERTION_FAILED',
  'UNKNOWN_OUTCOME',
  /** Today's cloud browser time is used up, so nothing was opened. Try again after 00:00 UTC. */
  'BROWSER_ALLOWANCE_USED',
  'TIMEOUT',
  'PROVIDER_UNAVAILABLE',
  'INTERNAL',
]);
export type RunErrorCode = z.infer<typeof runErrorCodeSchema>;

export const runErrorSchema = z.object({
  code: runErrorCodeSchema,
  /** Safe to show to a person or an agent. Never contains page content. Can repeat input values. */
  message: z.string(),
});

const scalarSchema = z.union([z.string(), z.number(), z.boolean()]);

export const runResultSchema = z.object({
  /**
   * `not_found`: the site itself reported that no record matches. Verified, with no output.
   * `dry_run`: a write skill's test stopped before its submit, after checking the form (ADR 0016).
   */
  outcome: z.enum(['completed', 'not_found', 'dry_run']),
  /** A list result is an array of rows, at most MAX_ROWS of them (ADR 0015). */
  output: z
    .record(
      z.string(),
      z.union([scalarSchema, z.array(z.record(z.string(), scalarSchema)).max(MAX_ROWS)]),
    )
    .nullable(),
  evidence: z.object({
    /** Origin and path only. */
    source_url: z.string(),
    observed_at: z.string(),
    checks: z.array(z.object({ check: z.string(), passed: z.boolean() })),
    /** For each list result, how many rows the page showed. More than the output holds when capped. */
    rows_on_page: z.record(z.string(), z.number().int().min(0)).optional(),
  }),
  /** For a write skill: whether the declared request was sent, and what the site answered. */
  change: z
    .object({
      submitted: z.boolean(),
      request: z.string(),
      status: z.number().int().nullable(),
    })
    .optional(),
});
export type RunResult = z.infer<typeof runResultSchema>;

export const runViewSchema = z.object({
  run_id: z.string(),
  skill_id: z.string(),
  version_id: z.string(),
  contract_hash: z.string(),
  status: runStatusSchema,
  /** True once the status can no longer change. */
  finished: z.boolean(),
  /** Set only when status is `succeeded`. */
  result: runResultSchema.nullable(),
  /** Set only when the run finished without success. */
  error: runErrorSchema.nullable(),
  /**
   * A picture of the page as the run left it, behind a signed link that expires (ADR 0011). Set for
   * finished runs that have one. Supporting proof only: the result above is what was verified.
   */
  proof: z.object({ url: z.string().url(), expires_at: z.string() }).nullable().default(null),
  /** For a submitted change: the page just before the submit, behind the same kind of link. */
  proof_before: z
    .object({ url: z.string().url(), expires_at: z.string() })
    .nullable()
    .default(null),
  created_at: z.string(),
  updated_at: z.string(),
});
export type RunView = z.infer<typeof runViewSchema>;

export const runResponseSchema = z.discriminatedUnion('ok', [
  z.object({
    ok: z.literal(true),
    request_id: z.string(),
    /** True when the idempotency key matched an earlier request. */
    duplicate: z.boolean(),
    run: runViewSchema,
  }),
  z.object({ ok: z.literal(false), request_id: z.string(), error: runErrorSchema }),
]);
export type RunResponse = z.infer<typeof runResponseSchema>;

export const runsContract = {
  start: oc.input(startRunRequestSchema).output(runResponseSchema),
  status: oc.input(z.strictObject({ run_id: z.string() })).output(runResponseSchema),
};

/**
 * POST /v1/approvals. Sent by the Taughtly page in Jira itself, so the token names the signed-in person
 * (ADR 0016). Rovo, MCP clients, schedules and Automation run without one, so they cannot approve.
 */
export const createApprovalRequestSchema = z.strictObject({
  skill: skillContractSchema,
  contract_hash: z.string().regex(/^[0-9a-f]{64}$/),
  inputs: z.record(z.string(), z.unknown()),
});
export type CreateApprovalRequest = z.input<typeof createApprovalRequestSchema>;

export const approvalViewSchema = z.object({
  approval_id: z.string(),
  approver_account_id: z.string(),
  approved_at: z.string(),
  expires_at: z.string(),
  /** The hash the approval is bound to. */
  approval_hash: z.string(),
});
export type ApprovalView = z.infer<typeof approvalViewSchema>;

export const approvalResponseSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), approval: approvalViewSchema }),
  z.object({ ok: z.literal(false), error: runErrorSchema }),
]);
export type ApprovalResponse = z.infer<typeof approvalResponseSchema>;
