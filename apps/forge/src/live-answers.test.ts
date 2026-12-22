import type { RegisteredSkill } from '@taughtly/skill-schema';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  createLiveAnswers,
  type LiveAnswerRecord,
  type LiveAnswerStore,
  type MacroPlace,
} from './live-answers.js';
import {
  createFakeRunner,
  createMemoryStore,
  failed,
  orderStatusContract,
  verified,
} from './registry/memory-store.test-helper.js';
import { createRuns } from './registry/runs.js';
import { createRegistry } from './registry/service.js';

const ada = { accountId: 'ada' };
const grace = { accountId: 'grace' };
const place: MacroPlace = { pageId: '98306', localId: 'abc-123' };
const code = (value: string) =>
  expect.objectContaining({ detail: expect.objectContaining({ code: value }) });

let memory: ReturnType<typeof createMemoryStore>;
let skill: RegisteredSkill;
let saved: Map<string, LiveAnswerRecord>;
let clock: Date;

const answers: LiveAnswerStore = {
  get: async (p) => saved.get(`${p.pageId}:${p.localId}`),
  put: async (p, record) => void saved.set(`${p.pageId}:${p.localId}`, structuredClone(record)),
};

beforeEach(async () => {
  memory = createMemoryStore();
  saved = new Map();
  clock = new Date('2026-12-22T14:00:00.000Z');
  const created = await createRegistry(memory.store).create(ada, {
    contract: orderStatusContract,
  });
  skill = { ...created, status: 'published' };
  memory.records.set(created.contract.skill_id, skill);
});

function setup(...views: Parameters<typeof createFakeRunner>) {
  const fake = createFakeRunner(...views);
  const registry = createRegistry(memory.store);
  const runs = createRuns({
    store: memory.store,
    registry,
    runner: fake.runner,
    workItems: { addComment: async () => ({ added: true, visibility: 'internal' }) },
    wait: async () => {},
  });
  const live = createLiveAnswers({ registry, runs, answers, now: () => clock });
  return { live, ...fake };
}

const config = () => ({ skillId: skill.contract.skill_id, inputs: { order_id: 'PO-3003' } });
const later = (ms: number) => {
  clock = new Date(clock.getTime() + ms);
};

describe('a page view', () => {
  it('shows nothing yet and never starts a run', async () => {
    const { live, started } = setup();
    const view = await live.read(grace, place, config());
    expect(view).toMatchObject({ last: null, refreshing: null, blocked: null });
    expect(view.skill?.inputs).toEqual([{ title: 'Order ID', value: 'PO-3003' }]);
    expect(started).toHaveLength(0);
  });

  it('asks for configuration when the macro has none', async () => {
    const { live } = setup();
    await expect(live.read(grace, place, undefined)).rejects.toEqual(code('INPUT_REQUIRED'));
  });
});

describe('refreshing', () => {
  it('runs once, saves the verified answer and shows it on later views without a run', async () => {
    const { live, started } = setup(verified({ status: 'Delayed' }));
    const { runId } = await live.refresh(grace, place, config());
    expect(started).toHaveLength(1);
    expect(started[0]?.inputs).toEqual({ order_id: 'PO-3003' });
    expect((await live.read(grace, place, config())).refreshing).toEqual({ runId, mine: true });

    const checked = await live.check(grace, place, config(), { runId });
    expect(checked.last).toMatchObject({
      runId,
      outcome: 'found',
      fields: [{ title: 'Status', value: 'Delayed' }],
      sourceUrl: 'https://supplier.example/orders',
    });

    const view = await live.read(ada, place, config());
    expect(view.last?.fields).toEqual([{ title: 'Status', value: 'Delayed' }]);
    expect(view.refreshing).toBeNull();
    expect(started).toHaveLength(1);
  });

  it('reuses a running refresh and holds off a second one for a minute', async () => {
    const { live, started } = setup(verified({ status: 'Delayed' }));
    const first = await live.refresh(grace, place, config());
    expect(await live.refresh(grace, place, config())).toEqual(first);
    await expect(live.refresh(ada, place, config())).rejects.toEqual(code('QUOTA'));
    await live.check(grace, place, config(), first);
    await expect(live.refresh(ada, place, config())).rejects.toEqual(code('QUOTA'));
    later(61_000);
    await live.refresh(ada, place, config());
    expect(started).toHaveLength(2);
  });

  it('keeps the last answer when a refresh fails', async () => {
    const { live, answers: views } = setup(verified({ status: 'Delayed' }));
    const first = await live.refresh(grace, place, config());
    await live.check(grace, place, config(), first);
    later(61_000);
    views.splice(0, views.length, failed('TIMEOUT'));
    const second = await live.refresh(grace, place, config());
    const checked = await live.check(grace, place, config(), second);
    expect(checked.error).toMatchObject({ code: 'TIMEOUT' });
    expect(checked.last?.runId).toBe(first.runId);
    expect((await live.read(grace, place, config())).refreshing).toBeNull();
  });

  it('never shows an answer saved for other inputs', async () => {
    const { live } = setup(verified({ status: 'Delayed' }));
    const run = await live.refresh(grace, place, config());
    await live.check(grace, place, config(), run);
    const other = { ...config(), inputs: { order_id: 'PO-1001' } };
    expect((await live.read(grace, place, other)).last).toBeNull();
  });

  it('only lets the person who started a run read it', async () => {
    const { live } = setup(verified({ status: 'Delayed' }));
    const run = await live.refresh(grace, place, config());
    await expect(live.check(ada, place, config(), run)).rejects.toEqual(code('RUN_NOT_FOUND'));
  });
});

describe('refusals', () => {
  it('refuses a skill that writes, and leaves it out of the choices', async () => {
    memory.records.set(skill.contract.skill_id, {
      ...skill,
      contract: { ...skill.contract, effect: 'write' } as unknown as RegisteredSkill['contract'],
    });
    const { live, started } = setup();
    expect(await live.options(grace)).toEqual([]);
    expect((await live.read(grace, place, config())).blocked).toMatch(/change data/);
    await expect(live.refresh(grace, place, config())).rejects.toEqual(code('ACCESS_DENIED'));
    expect(started).toHaveLength(0);
  });

  it('refuses a draft and a skill this site does not have', async () => {
    const { live, started } = setup();
    memory.records.set(skill.contract.skill_id, { ...skill, status: 'draft' });
    await expect(live.refresh(ada, place, config())).rejects.toEqual(code('ACCESS_DENIED'));
    const elsewhere = { skillId: 'skill-from-another-site', inputs: {} };
    expect((await live.read(grace, place, elsewhere)).blocked).toMatch(/not available/);
    await expect(live.refresh(grace, place, elsewhere)).rejects.toEqual(code('ACCESS_DENIED'));
    expect(started).toHaveLength(0);
  });

  it('checks the inputs before any run', async () => {
    const { live, started } = setup();
    const missing = { skillId: skill.contract.skill_id, inputs: {} };
    await expect(live.refresh(grace, place, missing)).rejects.toEqual(code('INPUT_REQUIRED'));
    expect(started).toHaveLength(0);
  });

  it('lists published read-only skills for the configuration', async () => {
    const { live } = setup();
    expect(await live.options(grace)).toEqual([
      expect.objectContaining({ skillId: skill.contract.skill_id, name: skill.contract.title }),
    ]);
  });
});
