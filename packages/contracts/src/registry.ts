import type { RegisteredSkill, SkillContract } from '@taughtly/skill-schema';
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

/** A contract before the registry gives it an identity. The registry assigns both IDs. */
export type NewSkillContract = Omit<SkillContract, 'skill_id' | 'version_id'>;

export const createSkillInputSchema = z.strictObject({
  /** Checked against the canonical contract once the registry has added the IDs. */
  contract: z.record(z.string(), z.unknown()),
});
/** Names a skill and the revision the caller saw, for every change to an existing skill. */
export const skillRevisionInputSchema = z.strictObject({
  skillId: z.string().min(1).max(128),
  expectedRevision: z.int().min(1),
});

export type SkillRevisionInput = z.infer<typeof skillRevisionInputSchema>;

export interface SkillFieldSummary {
  name: string;
  title: string;
  type: string;
  required: boolean;
  description?: string;
}

export interface RegistrySkillSummary {
  skillId: string;
  versionId: string;
  name: string;
  intent: string;
  effect: SkillContract['effect'];
  sites: string[];
  inputs: SkillFieldSummary[];
  results: SkillFieldSummary[];
  status: RegisteredSkill['status'];
  testStatus: RegisteredSkill['test']['status'];
  /** False while no runner is connected. An agent must not promise a run. */
  canRun: boolean;
}

export interface SkillMatch extends RegistrySkillSummary {
  matchReason: string;
}

export interface DiscoverSkillsData {
  matches: SkillMatch[];
  /** More than one skill fits equally well, so the agent must ask instead of choosing. */
  ambiguous: boolean;
  message: string;
}

export interface SkillDetailsData extends RegistrySkillSummary {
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
  get(skillId: string): Promise<RegisteredSkill | undefined>;
  listOwnedBy(accountId: string): Promise<RegisteredSkill[]>;
  listPublished(): Promise<RegisteredSkill[]>;
  insert(record: RegisteredSkill): Promise<void>;
  /** Resolves to false when the stored revision is no longer `expectedRevision`. */
  replace(record: RegisteredSkill, expectedRevision: number): Promise<boolean>;
  remove(skillId: string, expectedRevision: number): Promise<boolean>;
  recordAgentCall(call: AgentCall): Promise<void>;
  listAgentCalls(accountId: string): Promise<AgentCall[]>;
}
