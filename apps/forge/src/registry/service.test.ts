import type { SkillRecord } from '@taughtly/skill-schema';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  createMemoryStore,
  invoiceContract,
  orderStatusContract,
} from './memory-store.test-helper.js';
import { createRegistry, MAX_SKILLS_PER_OWNER, type Registry } from './service.js';

const ada = { accountId: 'ada' };
const grace = { accountId: 'grace' };
const code = (value: string) =>
  expect.objectContaining({ detail: expect.objectContaining({ code: value }) });

let memory: ReturnType<typeof createMemoryStore>;
let registry: Registry;
let order: SkillRecord;

beforeEach(async () => {
  memory = createMemoryStore();
  registry = createRegistry(memory.store);
  order = await registry.create(ada, { contract: orderStatusContract });
});

const markTested = (contractHash = order.contractHash) =>
  memory.records.set(order.skillId, {
    ...order,
    test: { status: 'passed', contractHash, runId: 'run-1', testedAt: order.createdAt },
  });
const publishInput = () => ({ skillId: order.skillId, expectedRevision: 1 });

describe('creating', () => {
  it('starts as an untested draft owned by the verified caller', () => {
    expect(order).toMatchObject({
      ownerAccountId: 'ada',
      status: 'draft',
      test: { status: 'untested' },
      versionId: 'v1',
    });
  });

  it('hashes equal contracts equally, whatever the key order', async () => {
    const reordered = Object.fromEntries(Object.entries(orderStatusContract).reverse());
    const copy = await registry.create(ada, { contract: reordered });
    expect(copy.contractHash).toBe(order.contractHash);
    expect(copy.skillId).not.toBe(order.skillId);
  });

  it('rejects an owner or status smuggled into the input', async () => {
    await expect(
      registry.create(ada, { contract: orderStatusContract, ownerAccountId: 'grace' }),
    ).rejects.toEqual(code('INPUT_INVALID'));
    await expect(
      registry.create(ada, { contract: orderStatusContract, status: 'published' }),
    ).rejects.toEqual(code('INPUT_INVALID'));
  });

  it('stops at the per-person limit', async () => {
    for (let i = 1; i < MAX_SKILLS_PER_OWNER; i++) {
      await registry.create(ada, { contract: orderStatusContract });
    }
    await expect(registry.create(ada, { contract: orderStatusContract })).rejects.toEqual(
      code('QUOTA'),
    );
  });
});

describe('access', () => {
  it('hides a draft from everyone but its owner, with the same answer as a missing skill', async () => {
    expect((await registry.discover(grace, '')).matches).toEqual([]);
    const missing = await registry.details(grace, 'nope').catch((error) => error.detail);
    const draft = await registry.details(grace, order.skillId).catch((error) => error.detail);
    expect(draft).toEqual(missing);
    await expect(registry.run(grace, order.skillId, '{}')).rejects.toEqual(code('SKILL_NOT_FOUND'));
  });

  it('lets others see a published skill but not change it', async () => {
    markTested();
    await registry.publish(ada, publishInput());
    expect((await registry.details(grace, order.skillId)).ownedByCaller).toBe(false);
    await expect(
      registry.remove(grace, { skillId: order.skillId, expectedRevision: 2 }),
    ).rejects.toEqual(code('ACCESS_DENIED'));
  });
});

describe('publishing', () => {
  it('needs a passed test of this exact contract', async () => {
    await expect(registry.publish(ada, publishInput())).rejects.toEqual(code('TEST_REQUIRED'));
    markTested('0'.repeat(64));
    await expect(registry.publish(ada, publishInput())).rejects.toEqual(code('TEST_REQUIRED'));
    markTested();
    expect((await registry.publish(ada, publishInput())).status).toBe('published');
  });

  it('refuses a stale revision', async () => {
    markTested();
    await registry.publish(ada, publishInput());
    await expect(registry.publish(ada, publishInput())).rejects.toEqual(code('RESOURCE_CONFLICT'));
    await expect(registry.remove(ada, publishInput())).rejects.toEqual(code('RESOURCE_CONFLICT'));
  });
});

describe('discovery', () => {
  it('finds a record as soon as it is created and forgets it once deleted', async () => {
    expect((await registry.discover(ada, 'find invoice')).matches).toEqual([]);
    const invoice = await registry.create(ada, { contract: invoiceContract });
    expect((await registry.discover(ada, 'find invoices')).matches).toMatchObject([
      { skillId: invoice.skillId, canRun: false, matchReason: 'Matches: invoice' },
    ]);
    await registry.remove(ada, { skillId: invoice.skillId, expectedRevision: 1 });
    expect((await registry.discover(ada, 'find invoices')).matches).toEqual([]);
  });

  it('flags equal matches so the agent asks', async () => {
    await registry.create(ada, { contract: orderStatusContract });
    expect((await registry.discover(ada, 'order status')).ambiguous).toBe(true);
    expect((await registry.discover(ada, 'something unrelated')).matches).toEqual([]);
  });
});

describe('running', () => {
  it('never claims a run, even with valid inputs', async () => {
    const error = await registry
      .run(ada, order.skillId, '{"order_id":"A-100"}')
      .catch((failure) => failure.detail);
    expect(error).toMatchObject({ code: 'EXECUTION_UNAVAILABLE', details: { runStarted: false } });
  });

  it('reports missing, unknown and wrongly typed inputs', async () => {
    await expect(registry.run(ada, order.skillId, undefined)).rejects.toEqual(
      code('INPUT_REQUIRED'),
    );
    await expect(registry.run(ada, order.skillId, '{"order_id":7}')).rejects.toEqual(
      code('INPUT_INVALID'),
    );
    await expect(
      registry.run(ada, order.skillId, '{"order_id":"A","__proto__":"x"}'),
    ).rejects.toEqual(code('INPUT_INVALID'));
    for (const text of ['not json', '[]', '"text"', 'null']) {
      await expect(registry.run(ada, order.skillId, text)).rejects.toEqual(code('INPUT_INVALID'));
    }
  });
});
