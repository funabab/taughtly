import type { SkillRunReport, WorkItemPort } from '@taughtly/contracts';
import { contractHash, type RegisteredSkill } from '@taughtly/skill-schema';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createFakeRunner,
  createMemoryStore,
  orderStatusContract,
  verified,
} from './memory-store.test-helper.js';
import { createRuns } from './runs.js';
import { createRegistry, MAX_VERSIONS_PER_SKILL } from './service.js';

const ada = { accountId: 'ada' };
const grace = { accountId: 'grace' };
const code = (value: string) =>
  expect.objectContaining({ detail: expect.objectContaining({ code: value }) });

const renamed = { ...orderStatusContract, title: 'Supplier order status, v2' };

let memory: ReturnType<typeof createMemoryStore>;
let clock: number;

beforeEach(() => {
  memory = createMemoryStore();
  clock = Date.parse('2026-12-22T10:00:00Z');
});

/** Each call is a minute later, so tests and history entries have an order. */
const now = () => {
  clock += 60_000;
  return new Date(clock);
};

function setup(status = 'Delivered') {
  const fake = createFakeRunner(verified({ status }));
  const registry = createRegistry(memory.store, now);
  const runs = createRuns({
    store: memory.store,
    registry,
    runner: fake.runner,
    workItems: { addComment: vi.fn<WorkItemPort['addComment']>() },
    now,
    wait: async () => {},
  });
  return { registry, runs, ...fake };
}

const current = (skill: RegisteredSkill) =>
  memory.records.get(skill.contract.skill_id) as RegisteredSkill;
const ref = (skill: RegisteredSkill) => ({
  skillId: skill.contract.skill_id,
  expectedRevision: current(skill).revision,
});

/** Tests whatever is unpublished (the draft or the next version) and lets the check save it. */
async function passTest(env: ReturnType<typeof setup>, skill: RegisteredSkill) {
  const { runId } = (await env.runs.test(ada, {
    ...ref(skill),
    inputs: { order_id: 'A-1' },
    expected: { status: 'Delivered' },
  })) as SkillRunReport;
  const report = await env.runs.check(ada, { runId });
  expect(report.test?.verdict).toBe('passed');
  return report;
}

async function publishedV1(env = setup()) {
  const draft = await env.registry.create(ada, { contract: orderStatusContract });
  await passTest(env, draft);
  return env.registry.publish(ada, ref(draft));
}

describe('editing a draft', () => {
  it('changes it in place and asks for a new test', async () => {
    const env = setup();
    const draft = await env.registry.create(ada, { contract: orderStatusContract });
    await passTest(env, draft);
    const edited = await env.registry.edit(ada, { ...ref(draft), contract: renamed });
    expect(edited).toMatchObject({ status: 'draft', test: { status: 'untested' } });
    expect(edited.contract).toMatchObject({ title: renamed.title, version_id: 'v1' });
    expect(edited.contractHash).toBe(await contractHash(edited.contract));
    await expect(env.registry.publish(ada, ref(draft))).rejects.toEqual(code('TEST_REQUIRED'));
  });

  it('refuses a save that changes nothing', async () => {
    const env = setup();
    const draft = await env.registry.create(ada, { contract: orderStatusContract });
    await expect(
      env.registry.edit(ada, { ...ref(draft), contract: orderStatusContract }),
    ).rejects.toEqual(code('INPUT_INVALID'));
  });

  it('is for the owner only, and refuses a stale revision', async () => {
    const env = setup();
    const v1 = await publishedV1(env);
    await expect(env.registry.edit(grace, { ...ref(v1), contract: renamed })).rejects.toEqual(
      code('ACCESS_DENIED'),
    );
    await expect(
      env.registry.edit(ada, {
        skillId: v1.contract.skill_id,
        expectedRevision: 1,
        contract: renamed,
      }),
    ).rejects.toEqual(code('RESOURCE_CONFLICT'));
  });

  it('cannot reach a local address', async () => {
    const env = setup();
    const v1 = await publishedV1(env);
    const contract = { ...renamed, allowed_origins: ['https://db.internal'] };
    await expect(env.registry.edit(ada, { ...ref(v1), contract })).rejects.toEqual(
      code('INPUT_INVALID'),
    );
  });
});

describe('publishing version 2', () => {
  it('keeps v1 running until v2 has its own passed test, then switches', async () => {
    const env = setup();
    const v1 = await publishedV1(env);
    const edited = await env.registry.edit(ada, { ...ref(v1), contract: renamed });
    expect(edited.contract).toEqual(v1.contract);
    expect(edited.nextVersion?.contract).toMatchObject({ version_id: 'v2', title: renamed.title });

    // Agents and other people still see and run v1, and never see the pending edit.
    const seen = await env.registry.details(grace, v1.contract.skill_id);
    expect(seen).toMatchObject({ versionId: 'v1', name: orderStatusContract.title });
    const listed = (await env.registry.list(grace))[0];
    expect(listed?.nextVersion).toBeUndefined();
    await env.runs.start(grace, { skillId: v1.contract.skill_id, inputs: { order_id: 'A-1' } });
    expect(env.started.at(-1)).toMatchObject({ skill: { version_id: 'v1' } });

    await expect(env.registry.publish(ada, ref(v1))).rejects.toEqual(code('TEST_REQUIRED'));
    const test = await passTest(env, v1);
    expect(test.versionId).toBe('v2');
    // The test was of v2, so v1's own test record is untouched.
    expect(current(v1).test).toEqual(v1.test);
    expect(current(v1).nextVersion?.test.status).toBe('passed');

    const v2 = await env.registry.publish(ada, ref(v1));
    expect(v2).toMatchObject({ status: 'published', contract: { version_id: 'v2' } });
    expect(v2.nextVersion).toBeUndefined();
    expect(v2.history?.map(({ action, versionId }) => [action, versionId])).toEqual([
      ['published', 'v1'],
      ['published', 'v2'],
    ]);
    const report = (await env.runs.runForAgent(
      grace,
      v1.contract.skill_id,
      '{"order_id":"A-1"}',
    )) as SkillRunReport;
    expect(report.versionId).toBe('v2');
    expect(memory.runs.get(report.runId)).toMatchObject({
      versionId: 'v2',
      contractHash: v2.contractHash,
    });
  });

  it('stores every published version once, unchanged', async () => {
    const env = setup();
    const v1 = await publishedV1(env);
    await env.registry.edit(ada, { ...ref(v1), contract: renamed });
    await passTest(env, v1);
    await env.registry.publish(ada, ref(v1));
    const { versions, currentVersionId } = await env.registry.versions(grace, {
      skillId: v1.contract.skill_id,
    });
    expect(currentVersionId).toBe('v2');
    expect(versions.map(({ versionId }) => versionId)).toEqual(['v2', 'v1']);
    expect(versions[1]).toMatchObject({ contract: v1.contract, contractHash: v1.contractHash });
    expect(versions.every(({ test }) => test.contractHash !== undefined)).toBe(true);
  });

  it('a test of v1 started before the edit never counts for v2', async () => {
    const env = setup();
    const draft = await env.registry.create(ada, { contract: orderStatusContract });
    const { runId } = (await env.runs.test(ada, {
      ...ref(draft),
      inputs: { order_id: 'A-1' },
      expected: { status: 'Delivered' },
    })) as SkillRunReport;
    // The draft changes before the old test is read.
    await env.registry.edit(ada, { ...ref(draft), contract: renamed });
    await env.runs.check(ada, { runId });
    expect(current(draft).test.status).toBe('untested');
  });

  it('can be discarded without touching v1', async () => {
    const env = setup();
    const v1 = await publishedV1(env);
    await env.registry.edit(ada, { ...ref(v1), contract: renamed });
    const discarded = await env.registry.discardEdit(ada, ref(v1));
    expect(discarded.nextVersion).toBeUndefined();
    expect(discarded.contract).toEqual(v1.contract);
  });

  it('writes v1 for a skill published before versions were stored', async () => {
    const env = setup();
    const v1 = await publishedV1(env);
    // As saved by the previous release: no history and no version rows.
    const { history: _gone, ...legacy } = current(v1);
    memory.records.set(v1.contract.skill_id, legacy);
    memory.versions.clear();

    expect((await env.registry.versions(ada, { skillId: v1.contract.skill_id })).versions).toEqual([
      expect.objectContaining({ versionId: 'v1', publishedAt: legacy.updatedAt }),
    ]);
    await env.registry.edit(ada, { ...ref(v1), contract: renamed });
    await passTest(env, v1);
    await env.registry.publish(ada, ref(v1));
    expect([...memory.versions.keys()].sort()).toEqual([
      `${v1.contract.skill_id}:v1`,
      `${v1.contract.skill_id}:v2`,
    ]);
  });

  it(`stops at ${MAX_VERSIONS_PER_SKILL} published versions`, async () => {
    const env = setup();
    const v1 = await publishedV1(env);
    for (let n = 2; n <= MAX_VERSIONS_PER_SKILL; n++) {
      await env.registry.edit(ada, { ...ref(v1), contract: { ...renamed, title: `Version ${n}` } });
      await passTest(env, v1);
      await env.registry.publish(ada, ref(v1));
    }
    await expect(
      env.registry.edit(ada, { ...ref(v1), contract: { ...renamed, title: 'One more' } }),
    ).rejects.toEqual(code('QUOTA'));
  });
});

describe('rolling back', () => {
  async function publishedV2() {
    const env = setup();
    const v1 = await publishedV1(env);
    await env.registry.edit(ada, { ...ref(v1), contract: renamed });
    await passTest(env, v1);
    const v2 = await env.registry.publish(ada, ref(v1));
    return { env, v1, v2 };
  }

  it('makes v1 current again without a new test, and records who did it', async () => {
    const { env, v1, v2 } = await publishedV2();
    const back = await env.registry.rollback(ada, { ...ref(v2), versionId: 'v1' });
    expect(back).toMatchObject({
      status: 'published',
      contract: v1.contract,
      contractHash: v1.contractHash,
      test: v1.test,
    });
    expect(back.history?.at(-1)).toEqual({
      action: 'rolled_back',
      versionId: 'v1',
      contractHash: v1.contractHash,
      fromVersionId: 'v2',
      accountId: 'ada',
      at: back.updatedAt,
    });
    const report = (await env.runs.runForAgent(
      grace,
      v1.contract.skill_id,
      '{"order_id":"A-1"}',
    )) as SkillRunReport;
    expect(report.versionId).toBe('v1');
  });

  it('numbers the next edit after every version used so far', async () => {
    const { env, v2 } = await publishedV2();
    await env.registry.rollback(ada, { ...ref(v2), versionId: 'v1' });
    const edited = await env.registry.edit(ada, {
      ...ref(v2),
      contract: { ...renamed, title: 'Third try' },
    });
    expect(edited.nextVersion?.contract.version_id).toBe('v3');
  });

  it('refuses the current version, an unknown one, another person and a draft', async () => {
    const { env, v2 } = await publishedV2();
    await expect(env.registry.rollback(ada, { ...ref(v2), versionId: 'v2' })).rejects.toEqual(
      code('RESOURCE_CONFLICT'),
    );
    await expect(env.registry.rollback(ada, { ...ref(v2), versionId: 'v7' })).rejects.toEqual(
      code('INPUT_INVALID'),
    );
    await expect(env.registry.rollback(grace, { ...ref(v2), versionId: 'v1' })).rejects.toEqual(
      code('ACCESS_DENIED'),
    );
    const draft = await env.registry.create(ada, { contract: orderStatusContract });
    await expect(env.registry.rollback(ada, { ...ref(draft), versionId: 'v1' })).rejects.toEqual(
      code('INPUT_INVALID'),
    );
  });

  it('keeps a pending edit', async () => {
    const { env, v2 } = await publishedV2();
    await env.registry.edit(ada, { ...ref(v2), contract: { ...renamed, title: 'Third try' } });
    const back = await env.registry.rollback(ada, { ...ref(v2), versionId: 'v1' });
    expect(back.nextVersion?.contract).toMatchObject({ version_id: 'v3', title: 'Third try' });
  });
});

describe('deleting', () => {
  it('removes every version with the skill', async () => {
    const env = setup();
    const v1 = await publishedV1(env);
    expect(memory.versions.size).toBe(1);
    await env.registry.remove(ada, ref(v1));
    expect(memory.versions.size).toBe(0);
  });
});
