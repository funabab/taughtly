import { loginRefSchema, originSchema } from '@taughtly/skill-schema';
import { z } from 'zod';

/** Stored logins for sites behind a sign-in (ADR 0017). Only a Jira site admin may store or delete one. */
export const saveLoginRequestSchema = z.strictObject({
  origin: originSchema,
  username: z.string().min(1).max(500),
  password: z.string().min(1).max(500),
  actor_account_id: z.string().min(1).max(128),
});
export type SaveLoginRequest = z.infer<typeof saveLoginRequestSchema>;

/** What anyone may see about a stored login. Never the username or password. */
export const loginSummarySchema = z.object({
  login_ref: loginRefSchema,
  origin: z.string(),
  created_by: z.string(),
  created_at: z.string(),
});
export type LoginSummary = z.infer<typeof loginSummarySchema>;

export const loginResponseSchema = z.union([
  z.object({ ok: z.literal(true), logins: z.array(loginSummarySchema) }),
  z.object({ ok: z.literal(true), login: loginSummarySchema }),
  z.object({ ok: z.literal(true) }),
  z.object({ ok: z.literal(false), error: z.string() }),
]);
export type LoginResponse = z.infer<typeof loginResponseSchema>;
