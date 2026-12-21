import { invoke } from '@forge/bridge';
import type {
  AgentCall,
  NewSkillContract,
  RegistryError,
  RegistryResult,
} from '@taughtly/contracts';
import type { RegisteredSkill } from '@taughtly/skill-schema';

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
  agentCalls: () => call<AgentCall[]>('agentCalls.list'),
};

export function messageOf(error: unknown): string {
  return error instanceof RegistryRequestError
    ? error.message
    : 'Taughtly could not be reached. Check your connection and try again.';
}
