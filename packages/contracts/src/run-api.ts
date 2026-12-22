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
  /** `not_found`: the site itself reported that no record matches. Verified, with no output. */
  outcome: z.enum(['completed', 'not_found']),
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
