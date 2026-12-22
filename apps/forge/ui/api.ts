import { invoke } from '@forge/bridge';
import type {
  AddedResult,
  AgentCall,
  CaptureRecording,
  CheckSchedule,
  CreateScheduleInput,
  LoginSummary,
  NewSkillContract,
  RegistryError,
  RegistryResult,
  SkillRunReport,
  SkillVersionsData,
} from '@taughtly/contracts';
import type { CompileResult } from '@taughtly/skill-compiler';
import type { ExpectedValues, FieldValues, RegisteredSkill } from '@taughtly/skill-schema';
import type { ChangeNeeded, ChangeView } from '../src/registry/runs.js';

export class RegistryRequestError extends Error {
  constructor(readonly detail: RegistryError) {
    super([detail.message, detail.nextAction].filter(Boolean).join(' '));
  }
}

async function call<T>(name: string, payload?: Record<string, unknown>): Promise<T> {
  // The bridge only wraps responses in metadata when a call asks for it, and this one does not.
  const result = (await invoke(name, payload)) as RegistryResult<T>;
  if (!result.ok) throw new RegistryRequestError(result.error);
  return result.data;
}

const revisionOf = ({ contract, revision }: RegisteredSkill) => ({
  skillId: contract.skill_id,
  expectedRevision: revision,
});

export const registry = {
  list: () => call<{ accountId: string; skills: RegisteredSkill[] }>('skills.list'),
  create: (contract: NewSkillContract) => call<RegisteredSkill>('skills.create', { contract }),
  remove: (skill: RegisteredSkill) => call<void>('skills.delete', revisionOf(skill)),
  publish: (skill: RegisteredSkill) => call<RegisteredSkill>('skills.publish', revisionOf(skill)),
  /** Changes a draft, or saves the next version of a published skill. */
  edit: (skill: RegisteredSkill, contract: NewSkillContract) =>
    call<RegisteredSkill>('skills.edit', { ...revisionOf(skill), contract }),
  discardEdit: (skill: RegisteredSkill) =>
    call<RegisteredSkill>('skills.discardEdit', revisionOf(skill)),
  rollback: (skill: RegisteredSkill, versionId: string) =>
    call<RegisteredSkill>('skills.rollback', { ...revisionOf(skill), versionId }),
  versions: (skill: RegisteredSkill) =>
    call<SkillVersionsData>('skills.versions', { skillId: skill.contract.skill_id }),
  test: (skill: RegisteredSkill, inputs: FieldValues, expected: ExpectedValues) =>
    call<SkillRunReport | ChangeNeeded>('skills.test', { ...revisionOf(skill), inputs, expected }),
  run: (skill: RegisteredSkill, inputs: FieldValues) =>
    call<SkillRunReport | ChangeNeeded>('skills.run', { skillId: skill.contract.skill_id, inputs }),
  changes: () => call<ChangeView[]>('changes.list'),
  runApproved: (changeId: string, approvalId: string) =>
    call<SkillRunReport>('changes.run', { changeId, approvalId }),
  checkRun: (runId: string) => call<SkillRunReport>('runs.check', { runId }),
  addResult: (runId: string, issueKey: string) =>
    call<AddedResult>('runs.addResult', { runId, issueKey }),
  compile: (recording: CaptureRecording) =>
    call<CompileResult>('recordings.compile', { recording }),
  agentCalls: () => call<AgentCall[]>('agentCalls.list'),
  /** Stored logins: everyone sees website and reference only; storing and deleting need a site admin. */
  logins: () => call<{ isSiteAdmin: boolean; logins: LoginSummary[] }>('logins.list'),
  saveLogin: (origin: string, username: string, password: string) =>
    call<LoginSummary>('logins.save', { origin, username, password }),
  deleteLogin: (loginRef: string) => call<void>('logins.delete', { loginRef }),
};

const scheduleRevision = ({ scheduleId, revision }: CheckSchedule) => ({
  scheduleId,
  expectedRevision: revision,
});

/** Scheduled checks (ADR 0013). The server keeps each person's own. */
export const schedules = {
  list: () => call<CheckSchedule[]>('schedules.list'),
  create: (input: CreateScheduleInput) => call<CheckSchedule>('schedules.create', { ...input }),
  setEnabled: (schedule: CheckSchedule, enabled: boolean) =>
    call<CheckSchedule>('schedules.setEnabled', { ...scheduleRevision(schedule), enabled }),
  remove: (schedule: CheckSchedule) => call<void>('schedules.delete', scheduleRevision(schedule)),
};

export function messageOf(error: unknown): string {
  return error instanceof RegistryRequestError
    ? error.message
    : 'Taughtly could not be reached. Check your connection and try again.';
}
