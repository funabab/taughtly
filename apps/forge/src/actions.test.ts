import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createActions } from './actions.js';
import { createMemoryStore, orderStatusContract } from './registry/memory-store.test-helper.js';
import { createRegistry } from './registry/service.js';

const ada = { principal: { accountId: 'ada' } };
let memory: ReturnType<typeof createMemoryStore>;
let skillId: string;
let jiraUser = { accountId: 'ada', displayName: 'Ada' };
const actions = () =>
  createActions({ store: memory.store, fetchCurrentUser: async () => jiraUser });

beforeEach(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  memory = createMemoryStore();
  jiraUser = { accountId: 'ada', displayName: 'Ada' };
  const contract = orderStatusContract;
  const record = await createRegistry(memory.store).create({ accountId: 'ada' }, { contract });
  skillId = record.contract.skill_id;
});
afterEach(() => vi.restoreAllMocks());

it('takes the caller from the platform context, never from the payload', async () => {
  const spoofed = {
    query: '',
    accountId: 'ada',
    context: { accountId: 'ada', principal: ada.principal },
  };
  expect(await actions().discoverSkills(spoofed, { accountId: 'grace' })).toMatchObject({
    ok: true,
    data: { matches: [] },
  });
  expect(await actions().discoverSkills(spoofed)).toMatchObject({
    ok: false,
    error: { code: 'ACCESS_DENIED' },
  });
});

it('accepts both documented places for the caller', async () => {
  for (const context of [ada, { accountId: 'ada' }]) {
    expect(await actions().getSkillDetails({ skillId }, context)).toMatchObject({ ok: true });
  }
});

it('confirms the caller with Jira and stops on a mismatch', async () => {
  expect(await actions().checkIdentity({}, ada)).toMatchObject({
    ok: true,
    data: { displayName: 'Ada', verifiedWithJira: true },
  });
  jiraUser = { accountId: 'grace', displayName: 'Grace' };
  const result = await actions().checkIdentity({}, ada);
  expect(result).toMatchObject({ ok: false, error: { code: 'ACCESS_DENIED' } });
  expect(JSON.stringify(result)).not.toContain('Grace');
});

it('records the call for its caller without input values', async () => {
  await actions().runSkill({ skillId, inputsJson: '{"order_id":"SECRET-1"}' }, ada);
  expect(memory.calls).toMatchObject([
    { tool: 'run-skill', actorAccountId: 'ada', outcome: 'EXECUTION_UNAVAILABLE' },
  ]);
  const logged = JSON.stringify([memory.calls, vi.mocked(console.log).mock.calls]);
  expect(logged).not.toContain('SECRET-1');
  expect(JSON.stringify(vi.mocked(console.log).mock.calls)).not.toContain('"ada"');
});

it('hides internal errors from the agent', async () => {
  memory.store.get = async () => {
    throw new Error('internal detail');
  };
  const result = await actions().getSkillDetails({ skillId }, ada);
  expect(result).toMatchObject({ ok: false, error: { code: 'PROVIDER_UNAVAILABLE' } });
  expect(JSON.stringify(result)).not.toContain('internal detail');
});
