import { expect, test } from 'vitest';
import { contractHash, type SkillContract, skillContractSchema, validateFields } from './index.js';

const contract = {
  schema_version: '1',
  skill_id: 'supplier-order-status',
  version_id: 'v1',
  title: 'Supplier order status',
  intent: 'Look up the delivery status of a supplier order',
  input_schema: {
    type: 'object',
    required: ['order_id'],
    properties: { order_id: { type: 'string', minLength: 3, maxLength: 20 } },
  },
  output_schema: {
    type: 'object',
    required: ['order_id', 'status'],
    properties: { order_id: { type: 'string' }, status: { type: 'string' } },
  },
  allowed_origins: ['https://supplier.example'],
  effect: 'read_only',
  nodes: [
    { id: 's1', op: 'navigate', path: '/orders' },
    { id: 's2', op: 'fill', locator: { label: 'Order number' }, value: { ref: 'input.order_id' } },
    {
      id: 's3',
      op: 'extract',
      mapping: { order_id: { test_id: 'order-id' }, status: { test_id: 'status' } },
    },
  ],
  assertions: [{ op: 'equal', left: { ref: 'output.order_id' }, right: { ref: 'input.order_id' } }],
} as const;

test('accepts a valid contract', () => {
  expect(skillContractSchema.safeParse(contract).success).toBe(true);
});

test.each([
  ['unknown operation', { nodes: [{ id: 'x', op: 'script', code: 'alert(1)' }] }],
  ['unknown key', { extra: true }],
  ['plain http origin', { allowed_origins: ['http://supplier.example'] }],
  ['origin with a path', { allowed_origins: ['https://supplier.example/a'] }],
  ['IP address', { allowed_origins: ['https://169.254.169.254'] }],
  ['internal host', { allowed_origins: ['https://metadata.google.internal'] }],
  ['localhost', { allowed_origins: ['https://localhost'] }],
  ['custom port', { allowed_origins: ['https://supplier.example:8443'] }],
  ['write effect', { effect: 'bounded_write' }],
  ['no assertions', { assertions: [] }],
  ['unknown ref', { assertions: [{ op: 'exists', value: { ref: 'output.nope' } }] }],
  ['required output never extracted', { nodes: [{ id: 's1', op: 'navigate', path: '/' }] }],
])('rejects %s', (_name, change) => {
  expect(skillContractSchema.safeParse({ ...contract, ...change }).success).toBe(false);
});

test('hash ignores key order but not content', async () => {
  const reordered = Object.fromEntries(Object.entries(contract).reverse());
  expect(await contractHash(reordered)).toBe(await contractHash(contract));
  expect(await contractHash({ ...contract, version_id: 'v2' })).not.toBe(
    await contractHash(contract),
  );
});

test('validates typed fields', () => {
  const schema = (skillContractSchema.parse(contract) as SkillContract).input_schema;
  expect(validateFields(schema, { order_id: 'PO-1001' })).toEqual({
    ok: true,
    values: { order_id: 'PO-1001' },
  });
  for (const bad of [{}, { order_id: 7 }, { order_id: 'x' }, { order_id: 'PO-1', other: 'y' }]) {
    expect(validateFields(schema, bad).ok).toBe(false);
  }
  expect(validateFields(schema, JSON.parse('{"order_id":"PO-1","__proto__":"x"}')).ok).toBe(false);
});
