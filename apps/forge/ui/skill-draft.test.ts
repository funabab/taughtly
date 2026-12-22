import { skillContractSchema } from '@taughtly/skill-schema';
import { expect, it } from 'vitest';
import {
  fromContract,
  newInput,
  newList,
  newResult,
  newStep,
  type SkillDraft,
  sampleDraft,
  sampleListDraft,
  toContract,
  toOrigin,
  withKept,
} from './skill-draft.js';

const draft = (): SkillDraft => ({
  title: 'Check supplier order status',
  intent: 'Look up the delivery status of a supplier order.',
  site: 'https://supplier.example/orders?tab=open',
  otherSites: [],
  inputs: [{ ...newInput(1), title: 'Order ID' }],
  steps: [
    { ...newStep(2, 'navigate'), path: '/orders' },
    { ...newStep(3, 'fill'), locator: { by: 'label', text: 'Order number' }, inputKey: 1 },
    { ...newStep(4, 'click'), locator: { by: 'button', text: 'Find order' } },
  ],
  results: [
    { ...newResult(5), title: 'Order ID', locator: { by: 'test_id', text: 'id' }, mustMatch: 1 },
    { ...newResult(6), title: 'Status', locator: { by: 'css', text: '.status' } },
  ],
  notFound: { by: 'test_id', text: 'no-results' },
});

it('builds a contract the canonical schema accepts', () => {
  const built = toContract(draft());
  if (!built.ok) throw new Error(JSON.stringify(built.errors));
  const parsed = skillContractSchema.parse({ ...built.contract, skill_id: 'a', version_id: 'v1' });
  expect(parsed.allowed_origins).toEqual(['https://supplier.example']);
  expect(parsed.nodes).toEqual([
    { id: 's1', op: 'navigate', path: '/orders' },
    { id: 's2', op: 'fill', locator: { label: 'Order number' }, value: { ref: 'input.order_id' } },
    {
      id: 's3',
      op: 'click',
      locator: { role: 'button', name: 'Find order' },
      declared_effect: 'lookup',
    },
    {
      id: 's4',
      op: 'extract',
      mapping: { order_id: { test_id: 'id' }, status: { css: '.status' } },
      not_found: { test_id: 'no-results' },
    },
  ]);
  expect(parsed.assertions).toContainEqual({
    op: 'equal',
    left: { ref: 'output.order_id' },
    right: { ref: 'input.order_id' },
  });
});

it('names every field that needs attention', () => {
  const broken = draft();
  broken.title = '';
  broken.site = 'http://supplier.example';
  broken.inputs = [newInput(1), { ...newInput(7), title: '123' }];
  broken.steps = [{ ...newStep(3, 'fill') }, { ...newStep(4, 'navigate'), path: '//evil.example' }];
  broken.results = [newResult(5)];
  const built = toContract(broken);
  expect(built.ok ? [] : Object.keys(built.errors).sort()).toEqual([
    'input-1',
    'input-7',
    'result-5',
    'result-5-locator',
    'site',
    'step-3-locator',
    'step-3-value',
    'step-4-path',
    'steps',
    'title',
  ]);
});

it('keeps only the origin of a public https address', () => {
  expect(toOrigin('supplier.example/a')).toBe('https://supplier.example');
  for (const site of ['', 'http://a.example', 'https://localhost', '192.168.0.1', 'a b']) {
    expect(toOrigin(site)).toBeUndefined();
  }
});

it('offers a sample that can be saved as it is', () => {
  const built = toContract(sampleDraft());
  if (!built.ok) throw new Error(JSON.stringify(built.errors));
  const ids = { skill_id: 'a', version_id: 'v1' };
  expect(skillContractSchema.safeParse({ ...built.contract, ...ids }).success).toBe(true);
});

it('builds the sample list skill as a typed list with a row check', () => {
  const built = toContract(sampleListDraft());
  if (!built.ok) throw new Error(JSON.stringify(built.errors));
  const parsed = skillContractSchema.parse({ ...built.contract, skill_id: 'a', version_id: 'v1' });
  expect(parsed.input_schema.properties.delivery_status).toEqual({
    type: 'string',
    title: 'Delivery status',
    enum: ['Delivered', 'In transit', 'Delayed'],
  });
  expect(parsed.output_schema).toEqual({
    type: 'object',
    additionalProperties: false,
    required: ['orders'],
    properties: {
      orders: {
        type: 'array',
        title: 'Orders',
        maxItems: 50,
        column_order: ['order_number', 'delivery_status', 'expected_delivery', 'items'],
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['order_number', 'delivery_status', 'expected_delivery', 'items'],
          properties: {
            order_number: { type: 'string', title: 'Order number' },
            delivery_status: { type: 'string', title: 'Delivery status' },
            expected_delivery: { type: 'string', title: 'Expected delivery' },
            items: { type: 'integer', title: 'Items' },
          },
        },
      },
    },
  });
  expect(parsed.nodes.at(-1)).toEqual({
    id: 's4',
    op: 'extract_list',
    field: 'orders',
    locator: { test_id: 'order-table' },
    columns: {
      order_number: { header: 'Order number' },
      delivery_status: { header: 'Delivery status' },
      expected_delivery: { header: 'Expected delivery' },
      items: { header: 'Items' },
    },
    empty: { test_id: 'no-orders' },
  });
  expect(parsed.assertions).toEqual([
    { op: 'exists', value: { ref: 'output.orders' } },
    {
      op: 'every_row',
      list: { ref: 'output.orders' },
      column: 'delivery_status',
      equals: { ref: 'input.delivery_status' },
    },
  ]);
});

it('asks for a list name, its place and at least one column', () => {
  const built = toContract({ ...sampleListDraft(), list: newList() });
  expect(built).toEqual({
    ok: false,
    errors: {
      'list-title': 'Enter a name that contains a letter from A to Z.',
      'list-locator': 'Say where the table or list is.',
      results: 'Add at least one column to read.',
    },
  });
});

it('fills the form from a saved list skill and saves the same contract again', () => {
  const built = toContract(sampleListDraft());
  if (!built.ok) throw new Error(JSON.stringify(built.errors));
  // Forge storage does not keep the order of object keys, so sort them as a store might.
  const sortKeys = (value: unknown): unknown =>
    Array.isArray(value)
      ? value.map(sortKeys)
      : value && typeof value === 'object'
        ? Object.fromEntries(
            Object.entries(value)
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([k, v]) => [k, sortKeys(v)]),
          )
        : value;
  const { draft: again, kept } = fromContract(sortKeys(built.contract) as typeof built.contract);
  expect(again.list?.columns.map(({ title, heading }) => [title, heading])).toEqual([
    ['Order number', ''],
    ['Delivery status', ''],
    ['Expected delivery', ''],
    ['Items', ''],
  ]);
  expect(again.inputs[0]?.choices).toBe('Delivered, In transit, Delayed');
  const rebuilt = toContract(again);
  if (!rebuilt.ok) throw new Error(JSON.stringify(rebuilt.errors));
  expect(withKept(rebuilt.contract, kept)).toEqual(built.contract);
});

it('refuses a sign-in in a skill that sends a change, before saving', () => {
  const changing = draft();
  changing.steps = [
    { ...newStep(2, 'navigate'), path: '/updates' },
    { ...newStep(8, 'sign_in'), loginRef: 'login_abcdefghijklmnopqrstuvwxyz' },
    {
      ...newStep(4, 'click'),
      locator: { by: 'button', text: 'Send request' },
      effect: 'submit',
      request: '/updates',
    },
  ];
  const built = toContract(changing);
  expect(built.ok ? undefined : built.errors.steps).toMatch(/sends a change cannot sign in/);
});
