import { Filter, FilterConditions, kvs, Sort } from '@forge/kvs';
import type { AgentCall, ChangeRequest, RegistryStore, SkillRun } from '@taughtly/contracts';
import { type RegisteredSkill, registeredSkillSchema } from '@taughtly/skill-schema';

const SKILL = 'skill';
const AGENT_CALL = 'agent-call';
const SKILL_RUN = 'skill-run';
const CHANGE_REQUEST = 'change-request';
const KEEP_30_DAYS = { ttl: { unit: 'DAYS', value: 30 } } as const;
const PAGE_SIZE = 100;
const MAX_PAGES = 5;
const RECENT_CALLS = 20;

/** Copies the fields that indexes and conditions need next to the full record. */
interface SkillRow {
  ownerAccountId: string;
  status: string;
  updatedAt: string;
  revision: number;
  record: RegisteredSkill;
}

const toRow = (record: RegisteredSkill): SkillRow => ({
  ownerAccountId: record.ownerAccountId,
  status: record.status,
  updatedAt: record.updatedAt,
  revision: record.revision,
  record,
});

async function listBy(index: 'by-owner' | 'by-status', value: string): Promise<RegisteredSkill[]> {
  const records: RegisteredSkill[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const query = kvs
      .entity<SkillRow>(SKILL)
      .query()
      .index(index, { partition: [value] })
      .sort(Sort.DESC)
      .limit(PAGE_SIZE);
    const { results, nextCursor } = await (cursor ? query.cursor(cursor) : query).getMany();
    for (const { key, value } of results) {
      // One record saved by an older schema must not take the whole library down.
      const parsed = registeredSkillSchema.safeParse(value.record);
      if (parsed.success) records.push(parsed.data);
      else console.warn(JSON.stringify({ event: 'registry.unreadable_record', skillId: key }));
    }
    if (!nextCursor) break;
    cursor = nextCursor;
  }
  return records;
}

async function get(skillId: string): Promise<RegisteredSkill | undefined> {
  const row = await kvs.entity<SkillRow>(SKILL).get(skillId);
  return row ? registeredSkillSchema.parse(row.record) : undefined;
}

const atRevision = <T extends { revision: number }>(revision: number) =>
  new Filter<T>().and('revision', FilterConditions.equalTo(revision));

const getRun = (runId: string) => kvs.entity<SkillRun>(SKILL_RUN).get(runId);
const getChange = (changeId: string) => kvs.entity<ChangeRequest>(CHANGE_REQUEST).get(changeId);

/** Forge does not document an error code for a failed condition, so check what is stored instead. */
async function commitIfUnchanged(
  read: () => Promise<{ revision: number } | undefined>,
  expectedRevision: number,
  commit: () => Promise<void>,
): Promise<boolean> {
  try {
    await commit();
    return true;
  } catch (error) {
    if ((await read())?.revision !== expectedRevision) return false;
    throw error;
  }
}

/** Forge scopes this storage to one app installation, which is the tenant boundary. */
export const forgeStore: RegistryStore = {
  get,
  listOwnedBy: (accountId) => listBy('by-owner', accountId),
  listPublished: () => listBy('by-status', 'published'),

  async insert(record) {
    await kvs.entity<SkillRow>(SKILL).set(record.contract.skill_id, toRow(record));
  },

  replace: (record, expectedRevision) =>
    commitIfUnchanged(
      () => get(record.contract.skill_id),
      expectedRevision,
      () =>
        kvs
          .transact()
          .set(record.contract.skill_id, toRow(record), {
            entityName: SKILL,
            conditions: atRevision(expectedRevision),
          })
          .execute(),
    ),

  remove: (skillId, expectedRevision) =>
    commitIfUnchanged(
      () => get(skillId),
      expectedRevision,
      () =>
        kvs
          .transact()
          .delete<SkillRow>(skillId, {
            entityName: SKILL,
            conditions: atRevision(expectedRevision),
          })
          .execute(),
    ),

  async recordAgentCall(call) {
    await kvs.entity<AgentCall>(AGENT_CALL).set(call.requestId, call, KEEP_30_DAYS);
  },

  async listAgentCalls(accountId) {
    const { results } = await kvs
      .entity<AgentCall>(AGENT_CALL)
      .query()
      .index('by-actor', { partition: [accountId] })
      .sort(Sort.DESC)
      .limit(RECENT_CALLS)
      .getMany();
    return results.map(({ value }) => value);
  },

  getRun,

  async insertRun(run) {
    await kvs.entity<SkillRun>(SKILL_RUN).set(run.runId, run, KEEP_30_DAYS);
  },

  replaceRun: (run, expectedRevision) =>
    commitIfUnchanged(
      () => getRun(run.runId),
      expectedRevision,
      () =>
        kvs
          .transact()
          .set(
            run.runId,
            run,
            { entityName: SKILL_RUN, conditions: atRevision<SkillRun>(expectedRevision) },
            KEEP_30_DAYS,
          )
          .execute(),
    ),

  getChange,

  async insertChange(change) {
    await kvs.entity<ChangeRequest>(CHANGE_REQUEST).set(change.changeId, change, KEEP_30_DAYS);
  },

  replaceChange: (change, expectedRevision) =>
    commitIfUnchanged(
      () => getChange(change.changeId),
      expectedRevision,
      () =>
        kvs
          .transact()
          .set(
            change.changeId,
            change,
            {
              entityName: CHANGE_REQUEST,
              conditions: atRevision<ChangeRequest>(expectedRevision),
            },
            KEEP_30_DAYS,
          )
          .execute(),
    ),

  async listChangesOf(accountId) {
    const { results } = await kvs
      .entity<ChangeRequest>(CHANGE_REQUEST)
      .query()
      .index('by-actor', { partition: [accountId] })
      .sort(Sort.DESC)
      .limit(RECENT_CALLS)
      .getMany();
    return results.map(({ value }) => value);
  },
};
