import type { CheckSchedule, RunView, ScheduleStore, WorkItemPort } from '@taughtly/contracts';
import type { RegisteredSkill } from '@taughtly/skill-schema';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createFakeRunner,
  createMemoryStore,
  failed,
  orderStatusContract,
  verified,
} from './memory-store.test-helper.js';
import { dueSlot } from './schedule-time.js';
import {
  createSchedules,
  MAX_FAILURES,
  SCHEDULED_SECONDS_PER_DAY,
  SECONDS_PER_RUN,
} from './schedules.js';
import { createRegistry } from './service.js';

const ada = { accountId: 'ada' };
const grace = { accountId: 'grace' };
const code = (value: string) =>
  expect.objectContaining({ detail: expect.objectContaining({ code: value }) });

function createMemoryScheduleStore() {
  const rows = new Map<string, CheckSchedule>();
  const usage = new Map<string, number>();
  const store: ScheduleStore = {
    get: async (id) => rows.get(id),
    listOwnedBy: async (id) => [...rows.values()].filter((s) => s.ownerAccountId === id),
    listOn: async () => [...rows.values()].filter((s) => s.state === 'on'),
    insert: async (s) => void rows.set(s.scheduleId, s),
    replace: async (s, revision) => {
      if (rows.get(s.scheduleId)?.revision !== revision) return false;
      rows.set(s.scheduleId, s);
      return true;
    },
    remove: async (id, revision) => rows.get(id)?.revision === revision && rows.delete(id),
    usedSeconds: async (day) => usage.get(day) ?? 0,
    addUsedSeconds: async (day, seconds) => void usage.set(day, (usage.get(day) ?? 0) + seconds),
  };
  return { store, rows, usage };
}

let memory: ReturnType<typeof createMemoryStore>;
let scheduleMemory: ReturnType<typeof createMemoryScheduleStore>;
let skill: RegisteredSkill;
let clock: Date;
let addComment: ReturnType<typeof vi.fn<WorkItemPort['addComment']>>;
let canEdit: ReturnType<typeof vi.fn<(key: string) => Promise<boolean>>>;
const actingAs: (string | undefined)[] = [];

beforeEach(async () => {
  memory = createMemoryStore();
  scheduleMemory = createMemoryScheduleStore();
  actingAs.length = 0;
  // Monday 22 December 2026, 07:58 UTC.
  clock = new Date('2026-12-22T07:58:00Z');
  addComment = vi.fn<WorkItemPort['addComment']>(async () => ({
    added: true,
    visibility: 'unconfirmed',
  }));
  canEdit = vi.fn(async () => true);
  const registry = createRegistry(memory.store);
  skill = await registry.create(ada, { contract: orderStatusContract });
  skill = { ...skill, status: 'published', test: { ...skill.test } };
  memory.records.set(skill.contract.skill_id, skill);
});

function setup(...answers: Partial<RunView>[]) {
  const fake = createFakeRunner(...answers);
  const schedules = createSchedules({
    store: memory.store,
    schedules: scheduleMemory.store,
    registry: createRegistry(memory.store),
    runner: fake.runner,
    jiraAs: (accountId) => {
      actingAs.push(accountId);
      return { addComment, canEdit };
    },
    now: () => clock,
    wait: async () => {},
  });
  return { schedules, ...fake };
}

const input = (change: object = {}) => ({
  skillId: skill.contract.skill_id,
  inputs: { order_id: 'PO-3003' },
  issueKey: 'proc-126',
  time: '08:00',
  timeZone: 'UTC',
  ...change,
});
const only = () => [...scheduleMemory.rows.values()][0] as CheckSchedule;
const at = (iso: string) => {
  clock = new Date(iso);
};

describe('dueSlot', () => {
  const daily = { frequency: 'daily' as const, time: '08:00', timeZone: 'Europe/London' };
  const since = new Date('2026-01-01T00:00:00Z');

  it('finds the slot for up to an hour after it, in the person’s time zone', () => {
    expect(dueSlot(daily, new Date('2026-12-22T07:59:00Z'), since)).toBeNull();
    expect(dueSlot(daily, new Date('2026-12-22T08:03:00Z'), since)).toBe('2026-12-22 08:00');
    expect(dueSlot(daily, new Date('2026-12-22T09:01:00Z'), since)).toBeNull();
    // British Summer Time: 08:00 in London is 07:00 UTC.
    expect(dueSlot(daily, new Date('2026-07-01T07:05:00Z'), since)).toBe('2026-07-01 08:00');
  });

  it('skips weekends for weekday checks', () => {
    const weekdays = { ...daily, frequency: 'weekdays' as const };
    expect(dueSlot(weekdays, new Date('2026-12-26T08:05:00Z'), since)).toBeNull();
    expect(dueSlot(weekdays, new Date('2026-12-28T08:05:00Z'), since)).toBe('2026-12-28 08:00');
  });

  it('runs hourly checks once an hour at the chosen minutes', () => {
    const hourly = { ...daily, frequency: 'hourly' as const, time: '00:15', timeZone: 'UTC' };
    expect(dueSlot(hourly, new Date('2026-12-22T13:20:00Z'), since)).toBe('2026-12-22 13:15');
    expect(dueSlot(hourly, new Date('2026-12-22T14:10:00Z'), since)).toBe('2026-12-22 13:15');
  });

  it('never runs a slot from before the check was turned on', () => {
    expect(
      dueSlot(daily, new Date('2026-12-22T08:03:00Z'), new Date('2026-12-22T08:01:00Z')),
    ).toBeNull();
  });
});

describe('setting up', () => {
  it('saves a daily check for a published read-only skill on a work item the person can edit', async () => {
    const { schedules } = setup();
    const saved = await schedules.create(ada, input());
    expect(saved).toMatchObject({
      ownerAccountId: 'ada',
      issueKey: 'PROC-126',
      frequency: 'daily',
      state: 'on',
      inputs: { order_id: 'PO-3003' },
    });
    // The person in session, not an impersonated one.
    expect(actingAs).toEqual([undefined]);
    expect(canEdit).toHaveBeenCalledWith('PROC-126');
  });

  it('refuses a work item the person cannot edit', async () => {
    canEdit.mockResolvedValue(false);
    await expect(setup().schedules.create(ada, input())).rejects.toEqual(code('ACCESS_DENIED'));
    expect(scheduleMemory.rows.size).toBe(0);
  });

  it('refuses drafts, missing inputs, unknown time zones and times more often than hourly', async () => {
    const { schedules } = setup();
    memory.records.set(skill.contract.skill_id, { ...skill, status: 'draft' });
    await expect(schedules.create(ada, input())).rejects.toEqual(code('TEST_REQUIRED'));
    memory.records.set(skill.contract.skill_id, skill);
    await expect(schedules.create(ada, input({ inputs: {} }))).rejects.toEqual(
      code('INPUT_REQUIRED'),
    );
    await expect(schedules.create(ada, input({ timeZone: 'Mars/Base' }))).rejects.toEqual(
      code('INPUT_INVALID'),
    );
    await expect(schedules.create(ada, input({ frequency: 'minute' }))).rejects.toEqual(
      code('INPUT_INVALID'),
    );
  });

  it('keeps each person’s checks to themselves', async () => {
    const { schedules } = setup();
    const saved = await schedules.create(ada, input());
    expect(await schedules.list(grace)).toEqual([]);
    const target = { scheduleId: saved.scheduleId, expectedRevision: 1 };
    await expect(schedules.setEnabled(grace, { ...target, enabled: false })).rejects.toEqual(
      code('RESOURCE_CONFLICT'),
    );
    await expect(schedules.remove(grace, target)).rejects.toEqual(code('RESOURCE_CONFLICT'));
    await schedules.remove(ada, target);
    expect(scheduleMemory.rows.size).toBe(0);
  });
});

describe('running', () => {
  it('runs once at the slot as the owner and adds a scheduled-check comment', async () => {
    const { schedules, started } = setup(verified({ status: 'Delayed' }));
    await schedules.create(ada, input());
    await schedules.tick();
    expect(started).toHaveLength(0);

    at('2026-12-22T08:02:00Z');
    actingAs.length = 0;
    await schedules.tick();
    expect(started).toEqual([
      expect.objectContaining({ actor_account_id: 'ada', inputs: { order_id: 'PO-3003' } }),
    ]);
    expect(started[0]?.idempotency_key).toBe(`schedule:${only().scheduleId}:2026-12-22 08:00`);
    expect(actingAs.every((id) => id === 'ada')).toBe(true);
    expect(addComment).toHaveBeenCalledWith(
      'PROC-126',
      expect.objectContaining({ scheduled: true, skillName: orderStatusContract.title }),
    );
    expect(only()).toMatchObject({ last: { kind: 'posted' }, failures: 0 });
    expect(only().pending).toBeUndefined();

    // The same slot never runs again, even when the trigger repeats.
    at('2026-12-22T08:07:00Z');
    await schedules.tick();
    expect(started).toHaveLength(1);
    expect(addComment).toHaveBeenCalledTimes(1);
  });

  it('does not run while turned off, and not for a slot missed while off', async () => {
    const { schedules, started } = setup(verified({ status: 'Delayed' }));
    const saved = await schedules.create(ada, input());
    const off = await schedules.setEnabled(ada, {
      scheduleId: saved.scheduleId,
      expectedRevision: 1,
      enabled: false,
    });
    at('2026-12-22T08:02:00Z');
    await schedules.tick();
    await schedules.setEnabled(ada, {
      scheduleId: saved.scheduleId,
      expectedRevision: off.revision,
      enabled: true,
    });
    at('2026-12-22T08:10:00Z');
    await schedules.tick();
    expect(started).toHaveLength(0);
  });

  it('turns itself off when the owner can no longer edit the work item', async () => {
    const { schedules, started } = setup(verified({ status: 'Delayed' }));
    await schedules.create(ada, input());
    canEdit.mockResolvedValue(false);
    at('2026-12-22T08:02:00Z');
    await schedules.tick();
    expect(started).toHaveLength(0);
    expect(only()).toMatchObject({ state: 'off', offReason: expect.stringContaining('PROC-126') });
  });

  it('turns itself off when the skill is deleted', async () => {
    const { schedules, started } = setup();
    await schedules.create(ada, input());
    memory.records.clear();
    at('2026-12-22T08:02:00Z');
    await schedules.tick();
    expect(started).toHaveLength(0);
    expect(only().state).toBe('off');
  });

  it(`turns itself off after ${MAX_FAILURES} failed runs in a row`, async () => {
    const { schedules } = setup(failed('SELECTOR_CHANGED'));
    await schedules.create(ada, input({ frequency: 'hourly', time: '00:00' }));
    for (const hour of ['08', '09', '10']) {
      at(`2026-12-22T${hour}:01:00Z`);
      await schedules.tick();
    }
    expect(only()).toMatchObject({ state: 'off', failures: MAX_FAILURES });
    expect(addComment).not.toHaveBeenCalled();
  });

  it('stops for the day when scheduled checks used their share of browser time', async () => {
    const { schedules, started } = setup(verified({ status: 'Delayed' }));
    at('2026-12-21T23:50:00Z');
    await schedules.create(ada, input({ frequency: 'hourly', time: '00:00' }));
    const runsPerDay = Math.floor(SCHEDULED_SECONDS_PER_DAY / SECONDS_PER_RUN);
    for (let hour = 0; hour < runsPerDay + 2; hour++) {
      at(`2026-12-22T${String(hour).padStart(2, '0')}:01:00Z`);
      await schedules.tick();
    }
    expect(started).toHaveLength(runsPerDay);
    expect(only()).toMatchObject({ state: 'on', last: { kind: 'skipped' }, failures: 0 });
    // A new UTC day has a new share.
    at('2026-12-23T00:01:00Z');
    await schedules.tick();
    expect(started).toHaveLength(runsPerDay + 1);
  });

  it('skips the rest of the day when the site’s browser allowance is used up', async () => {
    const { schedules } = setup(failed('BROWSER_ALLOWANCE_USED'));
    await schedules.create(ada, input());
    at('2026-12-22T08:02:00Z');
    await schedules.tick();
    expect(only()).toMatchObject({ state: 'on', last: { kind: 'skipped' }, failures: 0 });
    expect(await scheduleMemory.store.usedSeconds('2026-12-22')).toBeGreaterThanOrEqual(
      SCHEDULED_SECONDS_PER_DAY,
    );
  });

  it('adds a run that finished after the trigger ended on the next trigger', async () => {
    const queued = { status: 'running' as const, finished: false };
    const answers = Array.from({ length: 20 }, () => queued);
    const { schedules, started } = setup(...answers, verified({ status: 'Delayed' }));
    await schedules.create(ada, input());
    at('2026-12-22T08:02:00Z');
    await schedules.tick();
    expect(only().pending?.runId).toBe('run-1');
    expect(addComment).not.toHaveBeenCalled();
    at('2026-12-22T08:07:00Z');
    await schedules.tick();
    expect(addComment).toHaveBeenCalledTimes(1);
    expect(started).toHaveLength(1);
  });
});
