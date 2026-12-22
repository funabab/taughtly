import type { DraftResponse, SkillDrafterPort } from '@taughtly/contracts';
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
let draftAnswer: DraftResponse = {
  ok: true,
  request_id: 'r1',
  outcome: { status: 'draft', contract: orderStatusContract, notes: ['A note.'] },
};
const drafter = { draft: vi.fn<SkillDrafterPort['draft']>(async () => draftAnswer) };
const actions = () =>
  createActions({
    store: memory.store,
    runner: runner.runner,
    workItems: { addComment: async () => ({ added: true, visibility: 'internal' }) },
    wait: async () => {},
    fetchCurrentUser: async () => jiraUser,
    drafter,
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
  draftAnswer = {
    ok: true,
    request_id: 'r1',
    outcome: { status: 'draft', contract: orderStatusContract, notes: ['A note.'] },
  };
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
    drafter,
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

const described = {
  pageUrl: 'https://supplier-demo.devfunsho.me/orders',
  name: 'Order delivery status',
  purpose: 'Look up the delivery status of an order.',
  inputsJson: '{"Order number":"PO-2002"}',
  results: 'Delivery status, Expected delivery',
};

it('saves a described skill as an untested draft that cannot run', async () => {
  drafter.draft.mockClear();
  const result = await actions().draftSkill(described, ada);
  expect(drafter.draft).toHaveBeenCalledWith({
    page_url: described.pageUrl,
    title: 'Order delivery status',
    intent: described.purpose,
    inputs: [{ name: 'Order number', example: 'PO-2002' }],
    results: ['Delivery status', 'Expected delivery'],
  });
  expect(result).toMatchObject({ ok: true, data: { drafted: true, status: 'draft' } });
  const saved = [...memory.records.values()].filter((r) => r.contract.skill_id !== skillId);
  expect(saved).toMatchObject([
    { ownerAccountId: 'ada', status: 'draft', test: { status: 'untested' } },
  ]);
  const newId = saved[0]?.contract.skill_id;
  expect(await actions().runSkill({ skillId: newId, inputsJson: '{}' }, ada)).toMatchObject({
    ok: false,
    error: { code: 'TEST_REQUIRED' },
  });
  expect(memory.calls.at(0)).toMatchObject({ tool: 'draft-skill', outcome: 'ok' });
  expect(JSON.stringify(memory.calls)).not.toContain('PO-2002');
});

it('asks for an example instead of reading the page without one', async () => {
  drafter.draft.mockClear();
  const result = await actions().draftSkill(
    { ...described, inputsJson: '{"Order number":""}', results: '' },
    ada,
  );
  expect(result).toMatchObject({ ok: true, data: { drafted: false } });
  expect(result.ok && !result.data.drafted && result.data.missing).toEqual([
    'One real Order number that exists on the site, so Taughtly can see where the answer appears. It is not saved in the skill.',
    'Which values to read from the result, such as a status.',
  ]);
  expect(drafter.draft).not.toHaveBeenCalled();
});

it('passes on what the page lacks and saves nothing', async () => {
  draftAnswer = {
    ok: true,
    request_id: 'r2',
    outcome: {
      status: 'needs_answers',
      missing: ['The result has nothing labelled “tracking link”.'],
      page_shows: { fields: ['Order number'], results: ['Delivery status'] },
    },
  };
  const before = memory.records.size;
  const result = await actions().draftSkill(described, ada);
  expect(result).toMatchObject({
    ok: true,
    data: { drafted: false, pageShows: { results: ['Delivery status'] } },
  });
  expect(memory.records.size).toBe(before);
});

it('reports an unreachable page reader as unavailable', async () => {
  draftAnswer = {
    ok: false,
    request_id: '',
    error: { code: 'PROVIDER_UNAVAILABLE', message: 'down' },
  };
  expect(await actions().draftSkill(described, ada)).toMatchObject({
    ok: false,
    error: { code: 'PROVIDER_UNAVAILABLE' },
  });
});
