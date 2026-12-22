import { Filter, FilterConditions, kvs, Sort } from '@forge/kvs';
import type { CheckSchedule, ScheduleStore } from '@taughtly/contracts';

const SCHEDULE = 'check-schedule';
const MAX_ON = 100;
const KEEP_2_DAYS = { ttl: { unit: 'DAYS', value: 2 } } as const;

/** Copies the fields that indexes and conditions need next to the full record. */
interface ScheduleRow {
  ownerAccountId: string;
  state: string;
  updatedAt: string;
  revision: number;
  record: CheckSchedule;
}

const toRow = (record: CheckSchedule): ScheduleRow => ({
  ownerAccountId: record.ownerAccountId,
  state: record.state,
  updatedAt: record.updatedAt,
  revision: record.revision,
  record,
});

async function listBy(index: 'by-owner' | 'by-state', value: string, limit: number) {
  const { results } = await kvs
    .entity<ScheduleRow>(SCHEDULE)
    .query()
    .index(index, { partition: [value] })
    .sort(Sort.DESC)
    .limit(limit)
    .getMany();
  return results.map(({ value }) => value.record);
}

async function get(scheduleId: string) {
  return (await kvs.entity<ScheduleRow>(SCHEDULE).get(scheduleId))?.record;
}

const atRevision = (revision: number) =>
  new Filter<ScheduleRow>().and('revision', FilterConditions.equalTo(revision));

/** Forge does not document an error code for a failed condition, so check what is stored instead. */
async function commitIfUnchanged(
  id: string,
  expectedRevision: number,
  commit: () => Promise<void>,
) {
  try {
    await commit();
    return true;
  } catch (error) {
    if ((await get(id))?.revision !== expectedRevision) return false;
    throw error;
  }
}

const usageKey = (day: string) => `schedule-usage-${day}`;

/** Forge scopes this storage to one app installation, which is the tenant boundary. */
export const forgeScheduleStore: ScheduleStore = {
  get,
  listOwnedBy: (accountId) => listBy('by-owner', accountId, 20),
  listOn: () => listBy('by-state', 'on', MAX_ON),

  async insert(schedule) {
    await kvs.entity<ScheduleRow>(SCHEDULE).set(schedule.scheduleId, toRow(schedule));
  },

  replace: (schedule, expectedRevision) =>
    commitIfUnchanged(schedule.scheduleId, expectedRevision, () =>
      kvs
        .transact()
        .set(schedule.scheduleId, toRow(schedule), {
          entityName: SCHEDULE,
          conditions: atRevision(expectedRevision),
        })
        .execute(),
    ),

  remove: (scheduleId, expectedRevision) =>
    commitIfUnchanged(scheduleId, expectedRevision, () =>
      kvs
        .transact()
        .delete<ScheduleRow>(scheduleId, {
          entityName: SCHEDULE,
          conditions: atRevision(expectedRevision),
        })
        .execute(),
    ),

  async usedSeconds(day) {
    return (await kvs.get<number>(usageKey(day))) ?? 0;
  },

  // Only the trigger writes this, one check at a time, so a plain read and write is enough.
  async addUsedSeconds(day, seconds) {
    const used = (await kvs.get<number>(usageKey(day))) ?? 0;
    await kvs.set(usageKey(day), used + seconds, KEEP_2_DAYS);
  },
};
