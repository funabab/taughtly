import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createActions } from './actions.js';
import {
  createFakeRunner,
  createMemoryStore,
  failed,
  orderStatusContract,
  verified,
} from './registry/memory-store.test-helper.js';
import { createRegistry } from './registry/service.js';

const ada = { principal: { accountId: 'ada' } };
let memory: ReturnType<typeof createMemoryStore>;
let skillId: string;
let jiraUser = { accountId: 'ada', displayName: 'Ada' };
let runner = createFakeRunner();
const actions = () =>
  createActions({
    store: memory.store,
    runner: runner.runner,
    workItems: { addComment: async () => ({ added: true, visibility: 'internal' }) },
    wait: async () => {},
    fetchCurrentUser: async () => jiraUser,
  });
const publish = () => {
  const record = memory.records.get(skillId);
  if (record) memory.records.set(skillId, { ...record, status: 'published' });
};

beforeEach(async () => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  memory = createMemoryStore();
  runner = createFakeRunner();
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
    { tool: 'run-skill', actorAccountId: 'ada', outcome: 'TEST_REQUIRED' },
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

it('lets the Forge consent request through', async () => {
  const consent = Object.assign(new Error('Authentication Required'), {
    name: 'NEEDS_AUTHENTICATION_ERR',
  });
  const { checkIdentity } = createActions({
    store: memory.store,
    runner: runner.runner,
    workItems: { addComment: async () => ({ added: true, visibility: 'internal' }) },
    fetchCurrentUser: () => Promise.reject(consent),
  });
  await expect(checkIdentity({}, ada)).rejects.toBe(consent);
});

it('waits for a verified result and gives an agent only that', async () => {
  publish();
  runner = createFakeRunner({ status: 'running' }, verified({ status: 'Delivered' }));
  const result = await actions().runSkill({ skillId, inputsJson: '{"order_id":"A-1"}' }, ada);
  expect(result).toMatchObject({
    ok: true,
    data: { finished: true, result: { output: { status: 'Delivered' } } },
  });
});

it('answers unfinished instead of guessing when the run takes too long', async () => {
  publish();
  runner = createFakeRunner({ status: 'running' });
  const result = await actions().runSkill({ skillId, inputsJson: '{"order_id":"A-1"}' }, ada);
  expect(result).toMatchObject({ ok: true, data: { finished: false, result: null } });
});

it('reports used-up browser time as a failure', async () => {
  publish();
  runner = createFakeRunner(failed('BROWSER_ALLOWANCE_USED'));
  expect(
    await actions().runSkill({ skillId, inputsJson: '{"order_id":"A-1"}' }, ada),
  ).toMatchObject({
    ok: false,
    error: {
      code: 'BROWSER_ALLOWANCE_USED',
      message: expect.stringContaining('did not return a verified result'),
    },
  });
});
