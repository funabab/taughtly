import type { FieldValues } from '@taughtly/skill-schema';
import { z } from 'zod';

/**
 * Scheduled checks (ADR 0013): a published, read-only skill that runs with fixed inputs and adds its
 * verified result to one work item. Hourly is the most often a check can run; daily is the default.
 */
export const checkFrequencySchema = z.enum(['daily', 'weekdays', 'hourly']);
export type CheckFrequency = z.infer<typeof checkFrequencySchema>;

export const createScheduleInputSchema = z.strictObject({
  skillId: z.string().min(1).max(128),
  inputs: z.record(z.string(), z.unknown()),
  issueKey: z.string().max(64),
  frequency: checkFrequencySchema.default('daily'),
  /** Local time of day, `HH:MM`. For hourly checks only the minutes count. */
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  /** IANA time zone of the person who sets it up, such as Europe/London. */
  timeZone: z.string().min(1).max(64),
});
export type CreateScheduleInput = z.input<typeof createScheduleInputSchema>;

export const scheduleRevisionInputSchema = z.strictObject({
  scheduleId: z.string().min(1).max(128),
  expectedRevision: z.int().min(1),
});
export const setScheduleEnabledInputSchema = scheduleRevisionInputSchema.extend({
  enabled: z.boolean(),
});

/** What happened the last time a check was due. */
export interface ScheduleOutcome {
  at: string;
  kind: 'posted' | 'failed' | 'skipped';
  message: string;
  runId?: string;
}

export interface CheckSchedule {
  scheduleId: string;
  /** Only this person sees, changes or is acted for by the schedule. */
  ownerAccountId: string;
  skillId: string;
  skillName: string;
  inputs: FieldValues;
  issueKey: string;
  frequency: CheckFrequency;
  time: string;
  timeZone: string;
  /** `on` checks run. `off` checks keep their settings until someone turns them on or deletes them. */
  state: 'on' | 'off';
  /** When it was last turned on. Slots before this never run. */
  onSince: string;
  /** Why Taughtly turned the check off by itself, if it did. */
  offReason?: string;
  /** The local slot, such as `2026-12-22 08:00`, that last started a run. Never runs twice. */
  lastSlot?: string;
  /** A run that started and has not been added to the work item yet. */
  pending?: { runId: string; since: string };
  last?: ScheduleOutcome;
  /** Failed runs in a row. Three turn the check off. */
  failures: number;
  createdAt: string;
  updatedAt: string;
  revision: number;
}

/** Storage for schedules and the site's daily count of scheduled runs. Scoped to one tenant. */
export interface ScheduleStore {
  get(scheduleId: string): Promise<CheckSchedule | undefined>;
  listOwnedBy(accountId: string): Promise<CheckSchedule[]>;
  listOn(): Promise<CheckSchedule[]>;
  insert(schedule: CheckSchedule): Promise<void>;
  /** Resolves to false when the stored revision is no longer `expectedRevision`. */
  replace(schedule: CheckSchedule, expectedRevision: number): Promise<boolean>;
  remove(scheduleId: string, expectedRevision: number): Promise<boolean>;
  /** Browser seconds that scheduled runs reserved on this UTC day, such as `2026-12-22`. */
  usedSeconds(day: string): Promise<number>;
  addUsedSeconds(day: string, seconds: number): Promise<void>;
}

/** Jira, acting for one named person who is not in session (Forge offline impersonation). */
export interface WorkItemAccessPort {
  /** True only when Jira says this person may both edit and comment on the work item. */
  canEdit(issueKey: string): Promise<boolean>;
}
