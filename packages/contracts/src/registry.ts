import { type SkillRecord, skillContractSchema, skillRecordSchema } from '@taughtly/skill-schema';
import { z } from 'zod';

/** Stable codes from docs/execution.md, section 8.4, that the registry can return today. */
export type RegistryErrorCode =
  | 'SKILL_NOT_FOUND'
  | 'ACCESS_DENIED'
  | 'INPUT_INVALID'
  | 'INPUT_REQUIRED'
  | 'TEST_REQUIRED'
  | 'EXECUTION_UNAVAILABLE'
  | 'RESOURCE_CONFLICT'
  | 'QUOTA'
  | 'PROVIDER_UNAVAILABLE';

export interface RegistryError {
  code: RegistryErrorCode;
  message: string;
  nextAction?: string;
  details?: Record<string, unknown>;
}

/** Every registry use case answers with this, whether it was called by the UI, Rovo or MCP. */
export type RegistryResult<T> =
  { ok: true; requestId: string; data: T } | { ok: false; requestId: string; error: RegistryError };

/** The verified caller. Adapters build it from the platform's context, never from tool inputs. */
export interface RegistryActor {
  accountId: string;
}

export const createSkillInputSchema = z.strictObject({ contract: skillContractSchema });
/** Names a skill and the revision the caller saw, for every change to an existing skill. */
export const skillRevisionInputSchema = z.strictObject({
  skillId: skillRecordSchema.shape.skillId,
  expectedRevision: skillRecordSchema.shape.revision,
});

export type CreateSkillInput = z.infer<typeof createSkillInputSchema>;
export type SkillRevisionInput = z.infer<typeof skillRevisionInputSchema>;

export interface SkillInputSummary {
  name: string;
  title: string;
  type: string;
  required: boolean;
  description?: string;
}

export interface SkillSummary {
  skillId: string;
  versionId: string;
  name: string;
  intent: string;
  effect: SkillRecord['contract']['effect'];
  inputs: SkillInputSummary[];
  status: SkillRecord['status'];
  testStatus: SkillRecord['test']['status'];
  /** False while no runner is connected. An agent must not promise a run. */
  canRun: boolean;
}

export interface SkillMatch extends SkillSummary {
  matchReason: string;
}

export interface DiscoverSkillsData {
  matches: SkillMatch[];
  /** More than one skill fits equally well, so the agent must ask instead of choosing. */
  ambiguous: boolean;
  message: string;
}

export interface SkillDetailsData extends SkillSummary {
  contractHash: string;
  ownedByCaller: boolean;
  updatedAt: string;
}

export type AgentTool = 'discover-skills' | 'get-skill-details' | 'run-skill' | 'check-identity';

/** One call an agent made. It keeps what was asked for and the outcome, never input values. */
export interface AgentCall {
  requestId: string;
  tool: AgentTool;
  actorAccountId: string;
  /** Skills returned or targeted by the call. */
  skillNames: string[];
  outcome: 'ok' | RegistryErrorCode;
  at: string;
}

/** Storage port. Every implementation is already scoped to one tenant. */
export interface RegistryStore {
  get(skillId: string): Promise<SkillRecord | undefined>;
  listOwnedBy(accountId: string): Promise<SkillRecord[]>;
  listPublished(): Promise<SkillRecord[]>;
  insert(record: SkillRecord): Promise<void>;
  /** Resolves to false when the stored revision is no longer `expectedRevision`. */
  replace(record: SkillRecord, expectedRevision: number): Promise<boolean>;
  remove(skillId: string, expectedRevision: number): Promise<boolean>;
  recordAgentCall(call: AgentCall): Promise<void>;
  listAgentCalls(accountId: string): Promise<AgentCall[]>;
}
