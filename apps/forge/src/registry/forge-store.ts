import { Filter, FilterConditions, kvs, Sort } from '@forge/kvs';
import type { AgentCall, ChangeRequest, RegistryStore, SkillRun } from '@taughtly/contracts';
import {
  type RegisteredSkill,
  registeredSkillSchema,
  type SkillVersion,
  skillVersionSchema,
} from '@taughtly/skill-schema';

const SKILL = 'skill';
const AGENT_CALL = 'agent-call';
const SKILL_RUN = 'skill-run';
const CHANGE_REQUEST = 'change-request';
const SKILL_VERSION = 'skill-version';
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

const versionKey = (skillId: string, versionId: string) => `${skillId}:${versionId}`;

/** ADR 0014 caps a skill at 20 versions, so one page holds them all. */
async function listVersions(skillId: string): Promise<SkillVersion[]> {
  const { results } = await kvs
    .entity<SkillVersion>(SKILL_VERSION)
    .query()
    .index('by-skill', { partition: [skillId] })
    .sort(Sort.DESC)
    .limit(PAGE_SIZE)
    .getMany();
  return results.flatMap(({ value }) => {
    const parsed = skillVersionSchema.safeParse(value);
    return parsed.success ? [parsed.data] : [];
  });
}

const getRun = (runId: string) => kvs.entity<SkillRun>(SKILL_RUN).get(runId);
/** Forge stores only declared attributes, so the change rides in `record` next to its index fields. */
interface ChangeRow {
  changeId: string;
  actorAccountId: string;
  createdAt: string;
  status: string;
  revision: number;
  record: ChangeRequest;
}

const toChangeRow = (change: ChangeRequest): ChangeRow => ({
  changeId: change.changeId,
  actorAccountId: change.actorAccountId,
  createdAt: change.createdAt,
  status: change.status,
  revision: change.revision,
  record: change,
});

const getChange = async (changeId: string) =>
  (await kvs.entity<ChangeRow>(CHANGE_REQUEST).get(changeId))?.record;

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

  replace: (record, expectedRevision, versions = []) =>
    commitIfUnchanged(
      () => get(record.contract.skill_id),
      expectedRevision,
      () => {
        const transaction = kvs.transact().set(record.contract.skill_id, toRow(record), {
          entityName: SKILL,
          conditions: atRevision(expectedRevision),
        });
        // Each version ID is new, because the record's revision check decides it.
        for (const version of versions) {
          transaction.set(versionKey(version.skillId, version.versionId), version, {
            entityName: SKILL_VERSION,
          });
        }
        return transaction.execute();
      },
    ),

  async remove(skillId, expectedRevision) {
    const versions = await listVersions(skillId);
    return commitIfUnchanged(
      () => get(skillId),
      expectedRevision,
      () => {
        const transaction = kvs.transact().delete<SkillRow>(skillId, {
          entityName: SKILL,
          conditions: atRevision(expectedRevision),
        });
        for (const { versionId } of versions) {
          transaction.delete(versionKey(skillId, versionId), { entityName: SKILL_VERSION });
        }
        return transaction.execute();
      },
    );
  },

  listVersions,

  async getVersion(skillId, versionId) {
    const value = await kvs.entity<SkillVersion>(SKILL_VERSION).get(versionKey(skillId, versionId));
    return value ? skillVersionSchema.parse(value) : undefined;
  },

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
    try {
      await kvs
        .entity<ChangeRow>(CHANGE_REQUEST)
        .set(change.changeId, toChangeRow(change), KEEP_30_DAYS);
    } catch (error) {
      // Names only, never values: which fields were empty when the store refused the change.
      const empty = Object.entries(change).flatMap(([name, value]) => (value === '' ? [name] : []));
      console.error(JSON.stringify({ event: 'store.change_refused', empty, error: String(error) }));
      throw error;
    }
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
            toChangeRow(change),
            {
              entityName: CHANGE_REQUEST,
              conditions: atRevision<ChangeRow>(expectedRevision),
            },
            KEEP_30_DAYS,
          )
          .execute(),
    ),

  async listChangesOf(accountId) {
    const { results } = await kvs
      .entity<ChangeRow>(CHANGE_REQUEST)
      .query()
      .index('by-actor', { partition: [accountId] })
      .sort(Sort.DESC)
      .limit(RECENT_CALLS)
      .getMany();
    return results.map(({ value }) => value.record);
  },
};
