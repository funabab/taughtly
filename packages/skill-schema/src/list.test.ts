import { expect, it } from 'vitest';
import { skillContractSchema, validateExpected, validateOutput } from './contract.js';

const columns = {
  order_number: { type: 'string', title: 'Order number' },
  status: { type: 'string', title: 'Delivery status' },
  items: { type: 'integer', title: 'Items' },
} as const;

const listContract = {
  schema_version: '1',
  skill_id: 'orders-by-status',
  version_id: 'v1',
  title: 'List orders by status',
  intent: 'List every order with one status',
  input_schema: {
    type: 'object',
    required: ['status'],
    properties: { status: { type: 'string', enum: ['Delivered', 'Delayed'] } },
  },
  output_schema: {
    type: 'object',
    required: ['orders'],
    properties: {
      orders: {
        type: 'array',
        title: 'Orders',
        maxItems: 50,
        items: { type: 'object', required: ['order_number'], properties: columns },
      },
    },
  },
  allowed_origins: ['https://portal.test'],
  effect: 'read_only',
  nodes: [
    { id: 's1', op: 'navigate', path: '/order-list' },
    { id: 's2', op: 'fill', locator: { label: 'Delivery status' }, value: { ref: 'input.status' } },
    { id: 's3', op: 'click', locator: { role: 'button', name: 'Show' }, declared_effect: 'lookup' },
    {
      id: 's4',
      op: 'extract_list',
      field: 'orders',
      locator: { test_id: 'order-table' },
      columns: {
        order_number: { header: 'Order number' },
        status: { header: 'Delivery status' },
        items: { position: 4 },
      },
      empty: { test_id: 'no-orders' },
    },
  ],
  assertions: [
    { op: 'exists', value: { ref: 'output.orders' } },
    {
      op: 'every_row',
      list: { ref: 'output.orders' },
      column: 'status',
      equals: { ref: 'input.status' },
    },
  ],
};

const problemsOf = (contract: unknown) => {
  const parsed = skillContractSchema.safeParse(contract);
  return parsed.success ? [] : parsed.error.issues.map((issue) => issue.message);
};

it('accepts a list result with typed columns', () => {
  expect(problemsOf(listContract)).toEqual([]);
});

it('refuses a list read as a single value, and a single value read as a list', () => {
  const nodes = listContract.nodes.slice(0, 3);
  expect(
    problemsOf({
      ...listContract,
      nodes: [...nodes, { id: 's4', op: 'extract', mapping: { orders: { test_id: 'x' } } }],
    }),
  ).toContain('List orders must be read with extract_list');
  expect(
    problemsOf({
      ...listContract,
      output_schema: { type: 'object', properties: { orders: { type: 'string' } } },
      assertions: [{ op: 'exists', value: { ref: 'output.orders' } }],
    }),
  ).toContain('extract_list s4 must fill a list output');
});

it('refuses columns that are unknown or never read, and checks on a missing column', () => {
  const extract = listContract.nodes[3] as Record<string, unknown>;
  expect(
    problemsOf({
      ...listContract,
      nodes: [
        ...listContract.nodes.slice(0, 3),
        { ...extract, columns: { order_number: { header: 'A' }, colour: { header: 'B' } } },
      ],
    }),
  ).toEqual(
    expect.arrayContaining([
      'Unknown column orders.colour',
      'Column orders.status is never read',
      'Column orders.items is never read',
    ]),
  );
  expect(
    problemsOf({
      ...listContract,
      assertions: [
        {
          op: 'every_row',
          list: { ref: 'output.orders' },
          column: 'colour',
          equals: { literal: 'x' },
        },
      ],
    }),
  ).toContain('Unknown column orders.colour');
});

it('only lets exists and every_row name a list', () => {
  expect(
    problemsOf({
      ...listContract,
      assertions: [{ op: 'equal', left: { ref: 'output.orders' }, right: { literal: 'x' } }],
    }),
  ).toContain('Unknown ref output.orders');
});

it('refuses more than 50 rows and more than 20 columns', () => {
  const orders = listContract.output_schema.properties.orders;
  expect(
    problemsOf({
      ...listContract,
      output_schema: {
        ...listContract.output_schema,
        properties: { orders: { ...orders, maxItems: 51 } },
      },
    }).length,
  ).toBeGreaterThan(0);
  const many = Object.fromEntries(
    Array.from({ length: 21 }, (_, i) => [`c${i}`, { type: 'string' }]),
  );
  expect(
    problemsOf({
      ...listContract,
      output_schema: {
        ...listContract.output_schema,
        properties: { orders: { ...orders, items: { type: 'object', properties: many } } },
      },
    }),
  ).toContain('A list needs 1 to 20 columns');
});

const schema = skillContractSchema.parse(listContract).output_schema;

it('validates every row of a list output', () => {
  expect(
    validateOutput(schema, {
      orders: [{ order_number: 'PO-1', status: 'Delayed', items: 3 }, { order_number: 'PO-2' }],
    }),
  ).toEqual({
    ok: true,
    values: {
      orders: [{ order_number: 'PO-1', status: 'Delayed', items: 3 }, { order_number: 'PO-2' }],
    },
  });
  expect(validateOutput(schema, { orders: [{ status: 'Delayed', items: 'many' }] })).toEqual({
    ok: false,
    problems: ['orders row 1 order_number: required', 'orders row 1 items: expected integer'],
  });
  expect(validateOutput(schema, { orders: 'PO-1' })).toEqual({
    ok: false,
    problems: ['orders: expected a list'],
  });
  const tooMany = Array.from({ length: 51 }, (_, i) => ({ order_number: `PO-${i}` }));
  expect(validateOutput(schema, { orders: tooMany })).toMatchObject({ ok: false });
});

it('takes a row count and partial known rows as what an author expects', () => {
  expect(
    validateExpected(schema, { orders: { count: 4, rows: [{ order_number: 'PO-3003' }] } }),
  ).toEqual({ ok: true, values: { orders: { count: 4, rows: [{ order_number: 'PO-3003' }] } } });
  expect(validateExpected(schema, { orders: { count: 0, rows: [] } })).toMatchObject({ ok: true });
  expect(validateExpected(schema, { orders: { rows: [{ order_number: 'PO-1' }] } })).toEqual({
    ok: false,
    problems: ['orders: give the number of rows as a whole number'],
  });
  expect(validateExpected(schema, { orders: { count: 2, rows: [] } })).toEqual({
    ok: false,
    problems: ['orders: give at least one row you know is there'],
  });
  expect(validateExpected(schema, { orders: { count: 2, rows: [{}] } })).toEqual({
    ok: false,
    problems: ['orders row 1: fill in at least one column'],
  });
  expect(validateExpected(schema, {})).toEqual({ ok: false, problems: ['orders: required'] });
});

it('keeps the column order in column_order, which must name every column once', async () => {
  const { listColumns } = await import('./contract.js');
  const withOrder = (column_order: string[]) => ({
    ...listContract,
    output_schema: {
      ...listContract.output_schema,
      properties: {
        orders: { ...listContract.output_schema.properties.orders, column_order },
      },
    },
  });
  const ordered = skillContractSchema.parse(withOrder(['items', 'order_number', 'status']));
  const list = ordered.output_schema.properties.orders;
  if (list?.type !== 'array') throw new Error('not a list');
  // A store may give the keys back sorted; the order still holds.
  const properties = Object.fromEntries(Object.entries(list.items.properties).sort());
  const sorted = { ...list, items: { ...list.items, properties } };
  expect(listColumns(sorted).map(([name]) => name)).toEqual(['items', 'order_number', 'status']);
  expect(skillContractSchema.safeParse(withOrder(['items', 'status'])).success).toBe(false);
  expect(skillContractSchema.safeParse(withOrder(['items', 'items', 'status'])).success).toBe(
    false,
  );
  expect(skillContractSchema.safeParse(withOrder(['items', 'order_number', 'nope'])).success).toBe(
    false,
  );
});
