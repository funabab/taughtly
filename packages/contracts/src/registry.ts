import type {
  ChangePlan,
  ExpectedValues,
  FieldValues,
  RegisteredSkill,
  SkillContract,
  SkillVersion,
  VersionEvent,
} from '@taughtly/skill-schema';
import { z } from 'zod';
import type { RunErrorCode, RunResponse, RunResult, RunView, StartRunRequest } from './run-api.js';

/** Stable codes from docs/execution.md, section 8.4. A failed run keeps the runtime's own code. */
export type RegistryErrorCode =
  | RunErrorCode
  | 'SKILL_NOT_FOUND'
  | 'INPUT_REQUIRED'
  | 'TEST_REQUIRED'
  | 'RESOURCE_CONFLICT'
  | 'RESULT_NOT_VERIFIED';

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

/** Replaces a draft, or the pending next version of a published skill (ADR 0014). */
export const editSkillInputSchema = skillRevisionInputSchema.extend({
  contract: z.record(z.string(), z.unknown()),
});
/** Makes an earlier published version current again. */
export const rollbackSkillInputSchema = skillRevisionInputSchema.extend({
  versionId: z.string().min(1).max(128),
});

/** Every published version of one skill, and who moved the current version when. */
export interface SkillVersionsData {
  skillId: string;
  currentVersionId: string;
  /** Newest first. */
  versions: SkillVersion[];
  /** Newest first. */
  history: VersionEvent[];
}

export interface SkillFieldSummary {
  name: string;
  title: string;
  /** `list` for a list result, whose columns are below. */
  type: string;
  required: boolean;
  description?: string;
  /** The only values the field takes, when the skill names them. */
  choices?: string[];
  /** The columns of each row of a list result. */
  columns?: SkillFieldSummary[];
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
  /** Only a published skill can run. An agent must not promise a run of a draft. */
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

export const startSkillRunInputSchema = skillRevisionInputSchema
  .pick({ skillId: true })
  .extend({ inputs: z.record(z.string(), z.unknown()) });
export const startSkillTestInputSchema = startSkillRunInputSchema.extend({
  expectedRevision: skillRevisionInputSchema.shape.expectedRevision,
  /** What the author knows the site shows for these inputs. */
  expected: z.record(z.string(), z.unknown()),
});
export const runIdInputSchema = z.strictObject({ runId: z.string().min(1).max(128) });
export const addResultInputSchema = runIdInputSchema.extend({ issueKey: z.string().max(64) });

/** The registry's own note about a run it started. The runtime keeps the run itself. */
export interface SkillRun {
  runId: string;
  skillId: string;
  versionId: string;
  contractHash: string;
  skillName: string;
  /** Only this person may read the run or use its result. */
  actorAccountId: string;
  purpose: 'test' | 'use';
  /** Set for a test only. */
  expected?: ExpectedValues;
  startedAt: string;
  /** `claimed` without `posted` means Jira never confirmed, so the comment may or may not exist. */
  delivery?: {
    status: 'claimed' | 'posted';
    issueKey: string;
    at: string;
    /** Set once posted. Missing on comments from before this was recorded. */
    visibility?: CommentVisibility;
  };
  revision: number;
}

export interface TestVerdict {
  /** `inconclusive` says nothing about the skill, such as when the browser was unavailable. */
  verdict: 'passed' | 'failed' | 'inconclusive';
  /** `field` names the output field that did not match. */
  problems: { field?: string; message: string }[];
}

/** One run as its owner sees it, in the page or in a chat. */
export interface SkillRunReport {
  runId: string;
  skillId: string;
  versionId: string;
  skillName: string;
  purpose: SkillRun['purpose'];
  status: RunView['status'];
  finished: boolean;
  /** Set only for a verified result. */
  result: RunResult | null;
  error: RegistryError | null;
  test: TestVerdict | null;
  addedTo: string | null;
  message: string;
  /** A picture of the page as the run left it, behind a link that expires (ADR 0011). */
  proof: RunView['proof'];
  /** For a submitted change: the page just before the submit (ADR 0016). */
  proofBefore?: RunView['proof_before'];
  /**
   * For agents, once finished with a result: the values and their source in one line, such as
   * "Status: Delayed (read from https://shop.example/orders at 2026-12-22 01:12 UTC) Proof: https://…".
   */
  answer?: string;
}

/** Starts and reads runs in the runtime. The implementation proves which site is calling. */
export interface SkillRunnerPort {
  start(request: StartRunRequest): Promise<RunResponse>;
  status(runId: string): Promise<RunResponse>;
}

export interface ResultComment {
  skillName: string;
  runId: string;
  result: RunResult;
  /** Labels for the output fields. */
  titles: Record<string, string>;
  /** Labels for the columns of each list result, by list and then column. */
  columns?: Record<string, Record<string, string>>;
  /** Signed link to the picture of the page, if the run has one. */
  proof?: RunView['proof'];
  /** Set when a scheduled check added it rather than a person (ADR 0013). */
  scheduled?: boolean;
}

/**
 * `internal`: Jira says customers cannot see the comment. `unconfirmed`: Jira did not say so. In a
 * service project customers may then see it. Other projects always answer this, and have no customers.
 */
export type CommentVisibility = 'internal' | 'unconfirmed';

export interface AddedResult {
  issueKey: string;
  runId: string;
  visibility: CommentVisibility;
  /** What the person must know about who can see the comment. */
  message: string;
}

export interface WorkItemPort {
  /** Comments as the caller. Throws when it is unknown whether the comment was added. */
  addComment(
    issueKey: string,
    comment: ResultComment,
  ): Promise<{ added: false } | { added: true; visibility: CommentVisibility }>;
}

export type AgentTool =
  | 'discover-skills'
  | 'get-skill-details'
  | 'run-skill'
  | 'check-run'
  | 'add-result-to-work-item'
  | 'check-identity'
  | 'draft-skill'
  | 'check-change';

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

/**
 * A change a write skill would make, waiting for the person who asked to approve it in the Taughtly
 * page in Jira (ADR 0016). Only that person can see or approve it.
 */
export interface ChangeRequest {
  changeId: string;
  skillId: string;
  versionId: string;
  contractHash: string;
  skillName: string;
  actorAccountId: string;
  purpose: 'test' | 'use';
  /** Where the request came from. Neither can approve. */
  requestedVia: 'app' | 'agent';
  inputs: FieldValues;
  plan: ChangePlan;
  createdAt: string;
  /** 15 minutes after it was asked for. */
  expiresAt: string;
  status: 'pending' | 'approved';
  approvalId?: string;
  approvedAt?: string;
  runId?: string;
  revision: number;
}

export const changeIdInputSchema = z.strictObject({ changeId: z.uuid() });
export const approveChangeInputSchema = changeIdInputSchema.extend({ approvalId: z.uuid() });

/** Storage port. Every implementation is already scoped to one tenant. */
export interface RegistryStore {
  get(skillId: string): Promise<RegisteredSkill | undefined>;
  listOwnedBy(accountId: string): Promise<RegisteredSkill[]>;
  listPublished(): Promise<RegisteredSkill[]>;
  insert(record: RegisteredSkill): Promise<void>;
  /**
   * Resolves to false when the stored revision is no longer `expectedRevision`. `versions` are new
   * published versions, written in the same transaction and never changed afterwards.
   */
  replace(
    record: RegisteredSkill,
    expectedRevision: number,
    versions?: SkillVersion[],
  ): Promise<boolean>;
  /** Also removes the skill's published versions, in the same transaction. */
  remove(skillId: string, expectedRevision: number): Promise<boolean>;
  listVersions(skillId: string): Promise<SkillVersion[]>;
  getVersion(skillId: string, versionId: string): Promise<SkillVersion | undefined>;
  recordAgentCall(call: AgentCall): Promise<void>;
  listAgentCalls(accountId: string): Promise<AgentCall[]>;
  getRun(runId: string): Promise<SkillRun | undefined>;
  insertRun(run: SkillRun): Promise<void>;
  /** Resolves to false when the stored revision is no longer `expectedRevision`. */
  replaceRun(run: SkillRun, expectedRevision: number): Promise<boolean>;
  getChange(changeId: string): Promise<ChangeRequest | undefined>;
  insertChange(change: ChangeRequest): Promise<void>;
  /** Resolves to false when the stored revision is no longer `expectedRevision`. */
  replaceChange(change: ChangeRequest, expectedRevision: number): Promise<boolean>;
  /** Newest first. */
  listChangesOf(accountId: string): Promise<ChangeRequest[]>;
}
