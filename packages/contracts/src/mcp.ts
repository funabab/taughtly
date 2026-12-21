// External MCP adapter contracts (V08, SF-49). Provider-neutral: no
// Cloudflare, Forge or MCP SDK imports belong in this file. The registry and
// token records here are the MCP-side view of a published skill version and
// an external client's grant; the canonical skill contract itself lives in
// @taughtly/skill-schema (owned by the Forge registry spike, V01).

import { z } from 'zod';

/** JSON Schema document (the subset used for skill input/output schemas). */
export type JsonSchema = Record<string, unknown>;

export const skillEffectSchema = z.enum(['read_only', 'bounded_write', 'high', 'blocked']);
export type SkillEffect = z.infer<typeof skillEffectSchema>;

export const skillTestStatusSchema = z.enum(['passed', 'stale', 'untested']);
export type SkillTestStatus = z.infer<typeof skillTestStatusSchema>;

/**
 * One immutable published skill version as the MCP adapter sees it.
 * `inputSchema`/`outputSchema` are JSON Schema object documents.
 */
export const skillRecordSchema = z.object({
  tenantId: z.string().min(1),
  skillId: z.string().min(1),
  versionId: z.string().min(1),
  title: z.string().min(1),
  description: z.string(),
  effect: skillEffectSchema,
  inputSchema: z.record(z.string(), z.unknown()),
  outputSchema: z.record(z.string(), z.unknown()),
  testStatus: skillTestStatusSchema,
  tags: z.array(z.string()),
  contractHash: z.string().optional(),
});
export type SkillRecord = z.infer<typeof skillRecordSchema>;

/** Actions an external MCP grant may allow. Named after the generic tools. */
export const mcpActionSchema = z.enum(['discover_skills', 'get_skill_details', 'execute_skill']);
export type McpAction = z.infer<typeof mcpActionSchema>;

/**
 * A scoped external-client access grant. Only the token hash is stored
 * (see AccessTokenStorePort); the raw token is shown to the client once.
 * `expiresAt` is epoch seconds. Revocation sets `revokedAt`.
 */
export const accessGrantSchema = z.object({
  tokenId: z.string().min(1),
  tenantId: z.string().min(1),
  clientId: z.string().min(1),
  skillIds: z.array(z.string().min(1)),
  actions: z.array(mcpActionSchema),
  expiresAt: z.number().int().positive(),
  revokedAt: z.number().int().nonnegative().nullable(),
});
export type AccessGrant = z.infer<typeof accessGrantSchema>;

export function grantPermitsSkill(grant: AccessGrant, skillId: string): boolean {
  return grant.skillIds.includes(skillId);
}

export function grantPermitsAction(grant: AccessGrant, action: McpAction): boolean {
  return grant.actions.includes(action);
}

/** Epoch-seconds clock. Injected everywhere so expiry/revocation are testable. */
export type Clock = () => number;

export const systemClock: Clock = () => Math.floor(Date.now() / 1000);

/**
 * Read access to published skill records. Implementations must scope every
 * read by tenant: a record from another tenant is indistinguishable from a
 * missing one. The Forge registry (V01) and the development fixture both
 * implement this port.
 */
export interface SkillRegistryPort {
  listSkills(tenantId: string): Promise<SkillRecord[]>;
  /** Latest version when `versionId` is omitted. */
  getSkill(tenantId: string, skillId: string, versionId?: string): Promise<SkillRecord | null>;
}

/**
 * Storage for access grants, keyed by token hash and by token id. The raw
 * access token is never stored. Resolved fresh on every request so that
 * revocation and expiry take effect immediately.
 */
export interface AccessTokenStorePort {
  resolveByHash(tokenHash: string): Promise<AccessGrant | null>;
  resolveByTokenId(tokenId: string): Promise<AccessGrant | null>;
  revoke(tokenId: string, revokedAt: number): Promise<void>;
}

/** Generic MCP tool inputs (docs/integrations.md section 9.2). */
export const discoverSkillsInputSchema = z.strictObject({
  intent: z.string().min(1).max(500).optional(),
  limit: z.number().int().min(1).max(50).optional(),
  cursor: z.string().max(200).optional(),
});
export type DiscoverSkillsInput = z.infer<typeof discoverSkillsInputSchema>;

export const getSkillDetailsInputSchema = z.strictObject({
  skillId: z.string().min(1).max(128),
  versionId: z.string().min(1).max(128).optional(),
});
export type GetSkillDetailsInput = z.infer<typeof getSkillDetailsInputSchema>;

export const executeSkillInputSchema = z.strictObject({
  skillId: z.string().min(1).max(128),
  versionId: z.string().min(1).max(128).optional(),
  inputs: z.record(z.string(), z.unknown()),
  idempotencyKey: z.string().min(1).max(128).optional(),
  contextRef: z.string().max(500).optional(),
});
export type ExecuteSkillInput = z.infer<typeof executeSkillInputSchema>;

/** Stable error codes returned in tool result envelopes. */
export type McpToolErrorCode =
  'not_found' | 'forbidden' | 'validation_error' | 'execution_not_available';

export interface SkillSummary {
  skillId: string;
  versionId: string;
  title: string;
  description: string;
  effect: SkillEffect;
  requiredInputs: string[];
  testStatus: SkillTestStatus;
  matchReason: string;
}

/**
 * Stable namespaced tool name for a dynamic per-skill tool. Derived only
 * from the skill id so the name does not change when a new version is
 * published; the advertised schema always comes from the active version.
 */
export function dynamicSkillToolName(skillId: string): string {
  const sanitized = skillId.replace(/[^A-Za-z0-9_-]/g, '_');
  return `skill__${sanitized}`.slice(0, 128);
}
