import { randomUUID } from 'node:crypto';
import {
  type CheckSchedule,
  createScheduleInputSchema,
  type RegistryActor,
  type RegistryStore,
  type ScheduleOutcome,
  type ScheduleStore,
  type SkillRunnerPort,
  scheduleRevisionInputSchema,
  setScheduleEnabledInputSchema,
  type WorkItemAccessPort,
  type WorkItemPort,
} from '@taughtly/contracts';
import { checkFields, createRuns } from './runs.js';
import { dueSlot, isTimeZone, utcDay } from './schedule-time.js';
import { type Registry, RegistryFailure } from './service.js';

export const MAX_SCHEDULES_PER_OWNER = 5;
/** The worker reserves this much browser time for each run, its hard cap per run. */
export const SECONDS_PER_RUN = 45;
/**
 * Scheduled checks may reserve at most this much of the site's daily cloud browser time, which
 * the worker caps at 570 seconds for everyone. The rest stays free for people asking in person.
 */
export const SCHEDULED_SECONDS_PER_DAY = 270;
/** Failed runs in a row before a check turns itself off. */
export const MAX_FAILURES = 3;
/** A run with no answer after this long counts as failed. */
const PENDING_LIMIT_MS = 15 * 60_000;
/** How long one trigger waits for the runs it started, so the result arrives in minutes. */
const SETTLE_WAIT_MS = 100_000;
const POLL_MS = 5_000;

type Jira = WorkItemPort & WorkItemAccessPort;

interface Dependencies {
  store: RegistryStore;
  schedules: ScheduleStore;
  registry: Registry;
  runner: SkillRunnerPort;
  /** Jira as the named person. Without an ID, as the person in session. */
  jiraAs: (accountId?: string) => Jira;
  now?: () => Date;
  wait?: (ms: number) => Promise<void>;
}

const notFound = () =>
  new RegistryFailure({
    code: 'RESOURCE_CONFLICT',
    message: 'No scheduled check with that ID is available to you.',
    nextAction: 'Reload the page.',
  });

const changed = () =>
  new RegistryFailure({
    code: 'RESOURCE_CONFLICT',
    message: 'This scheduled check changed since you opened it.',
    nextAction: 'Reload the page and try again.',
  });

export function createSchedules({
  store,
  schedules,
  registry,
  runner,
  jiraAs,
  now = () => new Date(),
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}: Dependencies) {
  /** Runs that act in Jira as the schedule's owner, who is not in session. */
  const runsFor = (accountId: string) =>
    createRuns({ store, registry, runner, workItems: jiraAs(accountId), now, wait });

  async function getOwned(actor: RegistryActor, input: unknown) {
    const { scheduleId, expectedRevision } = scheduleRevisionInputSchema.parse(input);
    const schedule = await schedules.get(scheduleId);
    if (schedule?.ownerAccountId !== actor.accountId) throw notFound();
    if (schedule.revision !== expectedRevision) throw changed();
    return schedule;
  }

  /** Saves a change, or nothing if another trigger changed the schedule first. */
  async function update(schedule: CheckSchedule, change: Partial<CheckSchedule>) {
    const next: CheckSchedule = {
      ...schedule,
      ...change,
      revision: schedule.revision + 1,
      updatedAt: now().toISOString(),
    };
    return (await schedules.replace(next, schedule.revision)) ? next : undefined;
  }

  const outcome = (kind: ScheduleOutcome['kind'], message: string, runId?: string) => ({
    at: now().toISOString(),
    kind,
    message,
    ...(runId ? { runId } : {}),
  });

  /** Turns the check off with a reason the owner sees on the Taughtly page. */
  function turnOff(schedule: CheckSchedule, reason: string) {
    const { pending: _, ...rest } = schedule;
    console.log(JSON.stringify({ event: 'schedule.turned_off', scheduleId: schedule.scheduleId }));
    return update(rest, { state: 'off', offReason: reason, last: outcome('failed', reason) });
  }

  function recordFailure(schedule: CheckSchedule, message: string, runId?: string) {
    const { pending: _, ...rest } = schedule;
    const failures = schedule.failures + 1;
    if (failures >= MAX_FAILURES) {
      return turnOff(
        { ...rest, failures },
        `Turned off after ${MAX_FAILURES} failed checks in a row. The last one said: ${message}`,
      );
    }
    return update(rest, { failures, last: outcome('failed', message, runId) });
  }

  /** Nothing is wrong with the check itself, so this never counts as a failure. */
  async function skipForToday(schedule: CheckSchedule, day: string) {
    // Mark the site's share as used, so no other check asks the browser again today.
    await schedules.addUsedSeconds(day, SCHEDULED_SECONDS_PER_DAY);
    const { pending: _, ...rest } = schedule;
    return update(rest, {
      last: outcome(
        'skipped',
        'Skipped: today’s cloud browser time for scheduled checks is used up. It resets at 00:00 UTC.',
      ),
    });
  }

  async function fire(schedule: CheckSchedule, slot: string) {
    // Claim the slot first, so a repeated trigger cannot start it again.
    const claimed = await update(schedule, { lastSlot: slot });
    if (!claimed) return undefined;
    const owner = { accountId: schedule.ownerAccountId };

    const skill = await store.get(schedule.skillId);
    if (skill?.status !== 'published' || skill.contract.effect !== 'read_only') {
      return turnOff(claimed, 'Turned off: the skill was deleted or can no longer run.');
    }
    let canEdit: boolean;
    try {
      canEdit = await jiraAs(owner.accountId).canEdit(schedule.issueKey);
    } catch (error) {
      console.error(JSON.stringify({ event: 'schedule.access_unknown', error: String(error) }));
      return recordFailure(claimed, 'Jira did not say whether you can still edit the work item.');
    }
    if (!canEdit) {
      return turnOff(claimed, `Turned off: you can no longer edit ${schedule.issueKey}.`);
    }

    const day = utcDay(now());
    if ((await schedules.usedSeconds(day)) + SECONDS_PER_RUN > SCHEDULED_SECONDS_PER_DAY) {
      return skipForToday(claimed, day);
    }
    // Counted before the run starts, at the most a run can use, so the share is never exceeded.
    await schedules.addUsedSeconds(day, SECONDS_PER_RUN);
    try {
      const report = await runsFor(owner.accountId).startScheduled(
        owner,
        schedule.skillId,
        schedule.inputs,
        `schedule:${schedule.scheduleId}:${slot}`,
      );
      return update(claimed, { pending: { runId: report.runId, since: now().toISOString() } });
    } catch (error) {
      if (!(error instanceof RegistryFailure)) throw error;
      if (error.detail.code === 'BROWSER_ALLOWANCE_USED') return skipForToday(claimed, day);
      return recordFailure(claimed, error.detail.message);
    }
  }

  /** Reads a started run, and adds a verified result to the work item once it has one. */
  async function settle(schedule: CheckSchedule) {
    const { pending } = schedule;
    if (!pending) return schedule;
    const owner = { accountId: schedule.ownerAccountId };
    const runs = runsFor(owner.accountId);
    let report: Awaited<ReturnType<typeof runs.check>>;
    try {
      report = await runs.check(owner, { runId: pending.runId });
    } catch (error) {
      if (!(error instanceof RegistryFailure)) throw error;
      return recordFailure(schedule, error.detail.message, pending.runId);
    }
    if (!report.finished) {
      if (now().getTime() - Date.parse(pending.since) < PENDING_LIMIT_MS) return schedule;
      return recordFailure(schedule, 'The cloud browser did not finish in time.', pending.runId);
    }
    if (!report.result) {
      if (report.error?.code === 'BROWSER_ALLOWANCE_USED') {
        return skipForToday(schedule, utcDay(now()));
      }
      const reason = report.error?.message ?? 'The run ended without a verified result.';
      return recordFailure(schedule, reason, pending.runId);
    }
    try {
      const added = await runs.addResult(
        owner,
        { runId: pending.runId, issueKey: schedule.issueKey },
        { scheduled: true },
      );
      const { pending: _, ...rest } = schedule;
      return update(rest, { failures: 0, last: outcome('posted', added.message, pending.runId) });
    } catch (error) {
      if (!(error instanceof RegistryFailure)) throw error;
      return recordFailure(schedule, error.detail.message, pending.runId);
    }
  }

  /** One pass over every check that is on. One bad check never stops the others. */
  async function tick() {
    const started: string[] = [];
    for (const schedule of await schedules.listOn()) {
      try {
        if (schedule.pending) {
          await settle(schedule);
          continue;
        }
        const slot = dueSlot(schedule, now(), new Date(schedule.onSince));
        if (!slot || slot === schedule.lastSlot) continue;
        const fired = await fire(schedule, slot);
        if (fired?.pending) started.push(fired.scheduleId);
      } catch (error) {
        console.error(
          JSON.stringify({
            event: 'schedule.tick_failed',
            scheduleId: schedule.scheduleId,
            error: String(error),
          }),
        );
      }
    }
    // Most runs finish within a minute, so wait for them rather than until the next trigger.
    for (let waited = 0; started.length > 0 && waited < SETTLE_WAIT_MS; waited += POLL_MS) {
      await wait(POLL_MS);
      for (const scheduleId of [...started]) {
        const current = await schedules.get(scheduleId).catch(() => undefined);
        const settled = current?.pending && current.state === 'on' ? await settle(current) : null;
        if (!settled?.pending) started.splice(started.indexOf(scheduleId), 1);
      }
    }
    return { started: started.length };
  }

  return {
    tick,

    list: (actor: RegistryActor) => schedules.listOwnedBy(actor.accountId),

    async create(actor: RegistryActor, input: unknown): Promise<CheckSchedule> {
      const parsed = createScheduleInputSchema.safeParse(input);
      const issueKey = parsed.success ? parsed.data.issueKey.trim().toUpperCase() : '';
      if (!parsed.success || !/^[A-Z][A-Z0-9_]*-[0-9]+$/.test(issueKey)) {
        throw new RegistryFailure({
          code: 'INPUT_INVALID',
          message: 'Choose a skill, its inputs, a time and a work item key such as SUP-12.',
        });
      }
      const { skillId, inputs, frequency, time, timeZone } = parsed.data;
      if (!isTimeZone(timeZone)) {
        throw new RegistryFailure({ code: 'INPUT_INVALID', message: 'That time zone is unknown.' });
      }
      const skill = await registry.getVisible(actor, skillId);
      if (skill.status !== 'published' || skill.contract.effect !== 'read_only') {
        throw new RegistryFailure({
          code: 'TEST_REQUIRED',
          message: 'Only published skills that only read a website can run on a schedule.',
        });
      }
      const values = checkFields(skill.contract.input_schema, inputs, 'inputs');
      const owned = await schedules.listOwnedBy(actor.accountId);
      if (owned.length >= MAX_SCHEDULES_PER_OWNER) {
        throw new RegistryFailure({
          code: 'QUOTA',
          message: `You can keep up to ${MAX_SCHEDULES_PER_OWNER} scheduled checks.`,
          nextAction: 'Delete one you no longer need.',
        });
      }
      // Jira answers for the person in session, so this is their own permission.
      if (!(await jiraAs().canEdit(issueKey))) {
        throw new RegistryFailure({
          code: 'ACCESS_DENIED',
          message: `You can only schedule checks on work items you can edit, and ${issueKey} is not one of them.`,
          nextAction: 'Check the key, or choose a work item you can edit.',
        });
      }
      const at = now().toISOString();
      const schedule: CheckSchedule = {
        scheduleId: randomUUID(),
        ownerAccountId: actor.accountId,
        skillId,
        skillName: skill.contract.title,
        inputs: values,
        issueKey,
        frequency,
        time,
        timeZone,
        state: 'on',
        onSince: at,
        failures: 0,
        createdAt: at,
        updatedAt: at,
        revision: 1,
      };
      await schedules.insert(schedule);
      console.log(JSON.stringify({ event: 'schedule.created', scheduleId: schedule.scheduleId }));
      return schedule;
    },

    async setEnabled(actor: RegistryActor, input: unknown): Promise<CheckSchedule> {
      const { enabled, ...revision } = setScheduleEnabledInputSchema.parse(input);
      const schedule = await getOwned(actor, revision);
      const { pending: _, offReason: __, ...rest } = schedule;
      // Turning on again never runs a slot that passed while it was off.
      const next = await update(
        rest,
        enabled ? { state: 'on', onSince: now().toISOString(), failures: 0 } : { state: 'off' },
      );
      if (!next) throw changed();
      return next;
    },

    async remove(actor: RegistryActor, input: unknown): Promise<void> {
      const schedule = await getOwned(actor, input);
      if (!(await schedules.remove(schedule.scheduleId, schedule.revision))) throw changed();
    },
  };
}

export type Schedules = ReturnType<typeof createSchedules>;
