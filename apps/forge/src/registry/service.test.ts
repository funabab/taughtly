import { contractHash, type RegisteredSkill } from '@taughtly/skill-schema';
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
let order: RegisteredSkill;

beforeEach(async () => {
  memory = createMemoryStore();
  registry = createRegistry(memory.store);
  order = await registry.create(ada, { contract: orderStatusContract });
});

const markTested = (contractHash = order.contractHash) =>
  memory.records.set(order.contract.skill_id, {
    ...order,
    test: { status: 'passed', contractHash, runId: 'run-1', testedAt: order.createdAt },
  });
const publishInput = () => ({ skillId: order.contract.skill_id, expectedRevision: 1 });

describe('creating', () => {
  it('starts as an untested draft owned by the verified caller', () => {
    expect(order).toMatchObject({
      ownerAccountId: 'ada',
      status: 'draft',
      test: { status: 'untested' },
    });
  });

  it('assigns its own identity, whatever the input says', async () => {
    const contract = {
      ...orderStatusContract,
      skill_id: order.contract.skill_id,
      version_id: 'v9',
    };
    const copy = await registry.create(ada, { contract });
    expect(copy.contract.skill_id).not.toBe(order.contract.skill_id);
    expect(copy.contract.version_id).toBe('v1');
    expect(copy.contractHash).toBe(await contractHash(copy.contract));
  });

  it.each([
    'https://localhost',
    'https://10.0.0.1',
    'https://[::1]',
    'https://intranet',
    'https://db.internal',
  ])('refuses the internal address %s', async (origin) => {
    const contract = { ...orderStatusContract, allowed_origins: [origin] };
    await expect(registry.create(ada, { contract })).rejects.toEqual(code('INPUT_INVALID'));
  });

  it('rejects an owner or status smuggled into the input', async () => {
    const contract = orderStatusContract;
    await expect(registry.create(ada, { contract, ownerAccountId: 'grace' })).rejects.toThrow();
    await expect(
      registry.create(ada, { contract: { ...contract, status: 'published' } }),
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
    const draft = await registry
      .details(grace, order.contract.skill_id)
      .catch((error) => error.detail);
    expect(draft).toEqual(missing);
    await expect(registry.run(grace, order.contract.skill_id, '{}')).rejects.toEqual(
      code('SKILL_NOT_FOUND'),
    );
  });

  it('lets others see a published skill but not change it', async () => {
    markTested();
    await registry.publish(ada, publishInput());
    expect((await registry.details(grace, order.contract.skill_id)).ownedByCaller).toBe(false);
    await expect(
      registry.remove(grace, { skillId: order.contract.skill_id, expectedRevision: 2 }),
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
      { skillId: invoice.contract.skill_id, canRun: false, matchReason: 'Matches: invoice' },
    ]);
    await registry.remove(ada, { skillId: invoice.contract.skill_id, expectedRevision: 1 });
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
      .run(ada, order.contract.skill_id, '{"order_id":"A-100"}')
      .catch((failure) => failure.detail);
    expect(error).toMatchObject({ code: 'EXECUTION_UNAVAILABLE', details: { runStarted: false } });
  });

  it('reports missing, unknown and wrongly typed inputs', async () => {
    await expect(registry.run(ada, order.contract.skill_id, undefined)).rejects.toEqual(
      code('INPUT_REQUIRED'),
    );
    await expect(registry.run(ada, order.contract.skill_id, '{"order_id":7}')).rejects.toEqual(
      code('INPUT_INVALID'),
    );
    await expect(
      registry.run(ada, order.contract.skill_id, '{"order_id":"A","__proto__":"x"}'),
    ).rejects.toEqual(code('INPUT_INVALID'));
    for (const text of ['not json', '[]', '"text"', 'null']) {
      await expect(registry.run(ada, order.contract.skill_id, text)).rejects.toEqual(
        code('INPUT_INVALID'),
      );
    }
  });
});
