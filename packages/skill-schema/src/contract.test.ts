import { expect, test } from 'vitest';
import {
  approvalHash,
  contractHash,
  planChange,
  type SkillContract,
  skillContractSchema,
  validateFields,
  writeProblems,
} from './index.js';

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

const write = {
  ...contract,
  skill_id: 'delivery-update',
  input_schema: {
    type: 'object',
    required: ['order_id', 'message'],
    properties: { order_id: { type: 'string' }, message: { type: 'string', title: 'Message' } },
  },
  output_schema: {
    type: 'object',
    required: ['reference'],
    properties: { reference: { type: 'string' } },
  },
  effect: 'write',
  submit_request: { method: 'POST', path: '/updates' },
  nodes: [
    { id: 's1', op: 'navigate', path: '/updates' },
    { id: 's2', op: 'fill', locator: { label: 'Order number' }, value: { ref: 'input.order_id' } },
    { id: 's3', op: 'fill', locator: { label: 'Message' }, value: { ref: 'input.message' } },
    {
      id: 's4',
      op: 'click',
      locator: { role: 'button', name: 'Send request' },
      declared_effect: 'submit',
    },
    { id: 's5', op: 'extract', mapping: { reference: { test_id: 'ref' } } },
  ],
  assertions: [{ op: 'exists', value: { ref: 'output.reference' } }],
};

test('a write skill with one declared submit is valid, and its plan lists the exact change', () => {
  const parsed = skillContractSchema.parse(write);
  expect(planChange(parsed, { order_id: 'PO-3003', message: 'Any news?' })).toEqual({
    site: 'https://supplier.example',
    page: 'https://supplier.example/updates',
    fields: [
      { field: 'Order number', value: 'PO-3003' },
      { field: 'Message', value: 'Any news?' },
    ],
    button: 'Send request',
    request: { method: 'POST', url: 'https://supplier.example/updates' },
  });
  expect(planChange(skillContractSchema.parse(contract), {})).toBeNull();
});

test.each<[string, (c: typeof write) => unknown]>([
  ['no submit request', (c) => ({ ...c, submit_request: undefined })],
  ['a DELETE', (c) => ({ ...c, submit_request: { method: 'DELETE', path: '/updates' } })],
  ['a delete path', (c) => ({ ...c, submit_request: { method: 'POST', path: '/orders/delete' } })],
  ['a payment path', (c) => ({ ...c, submit_request: { method: 'POST', path: '/checkout' } })],
  ['a sign-in path', (c) => ({ ...c, submit_request: { method: 'POST', path: '/login' } })],
  ['an upload path', (c) => ({ ...c, submit_request: { method: 'POST', path: '/upload' } })],
  [
    'two submits',
    (c) => ({
      ...c,
      nodes: [...c.nodes.slice(0, 4), c.nodes[3] && { ...c.nodes[3], id: 's9' }, c.nodes[4]],
    }),
  ],
  [
    'a step after the submit',
    (c) => ({ ...c, nodes: [...c.nodes, { id: 's6', op: 'navigate', path: '/x' }] }),
  ],
  [
    'a password field',
    (c) => ({
      ...c,
      nodes: c.nodes.map((n) => (n.id === 's3' ? { ...n, locator: { label: 'Password' } } : n)),
    }),
  ],
  [
    'a card input',
    (c) => ({
      ...c,
      input_schema: {
        ...c.input_schema,
        properties: { ...c.input_schema.properties, card_number: { type: 'string' } },
      },
    }),
  ],
  [
    'a sign-in step',
    (c) => ({
      ...c,
      nodes: [
        c.nodes[0],
        {
          id: 's0',
          op: 'sign_in',
          login_ref: 'login_abcdefghijklmnopqrstuvwxyz',
          path: '/sign-in',
        },
        ...c.nodes.slice(1),
      ],
    }),
  ],
  [
    'a submit in a read-only skill',
    (c) => ({ ...c, effect: 'read_only', submit_request: undefined }),
  ],
])('%s is refused', (_name, change) => {
  expect(skillContractSchema.safeParse(change(write)).success).toBe(false);
});

test('the approval hash changes with any value, the plan or the approver', async () => {
  const parsed = skillContractSchema.parse(write);
  const inputs = { order_id: 'PO-3003', message: 'Any news?' };
  const subject = {
    contractHash: 'a'.repeat(64),
    versionId: 'v1',
    inputs,
    plan: planChange(parsed, inputs),
    approverAccountId: 'person-1',
  };
  const base = await approvalHash(subject);
  expect(await approvalHash({ ...subject })).toBe(base);
  const other = { ...inputs, message: 'Cancel it' };
  expect(await approvalHash({ ...subject, inputs: other })).not.toBe(base);
  expect(await approvalHash({ ...subject, approverAccountId: 'person-2' })).not.toBe(base);
  expect(await approvalHash({ ...subject, versionId: 'v2' })).not.toBe(base);
});

test('the example write skill is valid', async () => {
  const { default: example } = await import(
    '../../../examples/skills/delivery-update-request.json',
    {
      with: { type: 'json' },
    }
  );
  expect(skillContractSchema.safeParse(example).success).toBe(true);
});

test('a write skill that signs in is refused for that reason alone', () => {
  const signIn = {
    id: 's0',
    op: 'sign_in',
    login_ref: 'login_abcdefghijklmnopqrstuvwxyz',
    path: '/sign-in',
  } as const;
  const parsed = skillContractSchema.parse(write);
  const [first, ...rest] = parsed.nodes;
  if (!first) throw new Error('The write example has steps');
  expect(writeProblems({ ...parsed, nodes: [first, signIn, ...rest] })).toEqual([
    'A skill that sends a change cannot sign in',
  ]);
});

test.each([
  ['before', 0],
  ['after', 1],
])('a write skill that signs in %s opening its page is refused', (_where, at) => {
  const signIn = {
    id: 's0',
    op: 'sign_in',
    login_ref: 'login_abcdefghijklmnopqrstuvwxyz',
    path: '/sign-in',
  } as const;
  const parsed = skillContractSchema.parse(write);
  const nodes = [...parsed.nodes.slice(0, at), signIn, ...parsed.nodes.slice(at)];
  expect(writeProblems({ ...parsed, nodes })).toContain(
    'A skill that sends a change cannot sign in',
  );
  expect(skillContractSchema.safeParse({ ...write, nodes }).success).toBe(false);
});
