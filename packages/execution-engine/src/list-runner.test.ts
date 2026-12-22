import type { PageList, SkillPagePort } from '@taughtly/contracts';
import { type SkillLocator, skillContractSchema } from '@taughtly/skill-schema';
import { expect, it } from 'vitest';
import { runSkill, SkillRunError } from './skill-runner.js';

const skill = skillContractSchema.parse({
  schema_version: '1',
  skill_id: 'orders-by-status',
  version_id: 'v1',
  title: 'Orders by status',
  intent: 'List every order with one status',
  input_schema: {
    type: 'object',
    required: ['status'],
    properties: { status: { type: 'string' } },
  },
  output_schema: {
    type: 'object',
    required: ['orders'],
    properties: {
      orders: {
        type: 'array',
        title: 'Orders',
        maxItems: 3,
        items: {
          type: 'object',
          required: ['order_number'],
          properties: {
            order_number: { type: 'string', title: 'Order number' },
            status: { type: 'string', title: 'Delivery status' },
            items: { type: 'integer', title: 'Items' },
          },
        },
      },
    },
  },
  allowed_origins: ['https://portal.test'],
  effect: 'read_only',
  nodes: [
    { id: 's1', op: 'navigate', path: '/order-list' },
    { id: 's2', op: 'fill', locator: { css: '#status' }, value: { ref: 'input.status' } },
    { id: 's3', op: 'click', locator: { css: '#go' }, declared_effect: 'lookup' },
    {
      id: 's4',
      op: 'extract_list',
      field: 'orders',
      locator: { css: '#table' },
      columns: {
        order_number: { header: 'Order  number ' },
        status: { header: 'delivery status' },
        items: { position: 4 },
      },
      empty: { css: '#none' },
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
});

const headers = ['Order number', 'Delivery status', 'Expected', 'Items'];

function fakePage(after: { visible: string[]; list?: PageList | null }) {
  let visible = ['#status', '#go'];
  let url = 'about:blank';
  const asked: number[] = [];
  const has = (l: SkillLocator) => ('css' in l && visible.includes(l.css) ? 1 : 0);
  const page: SkillPagePort = {
    goto: async (to) => {
      url = to;
      return { status: 200, blocked: false };
    },
    currentUrl: () => url,
    fill: async () => {},
    click: async () => {
      visible = after.visible;
      url = 'https://portal.test/order-list?status=Delayed';
    },
    waitForAny: async (locators) => locators.findIndex((l) => has(l) > 0),
    count: async (l) => has(l),
    text: async () => '',
    readList: async (_, maxRows) => {
      asked.push(maxRows);
      return after.list === undefined ? null : after.list;
    },
    hasPasswordField: async () => false,
    signIn: async () => ({ kind: 'signed_in' }),
    blockedRequests: () => [],
    value: async () => '',
    formTarget: async () => null,
    allowSubmit: () => {},
    waitForSubmit: async () => ({ sent: false, status: 0 }),
  };
  return { page, asked };
}

const run = (page: SkillPagePort, status = 'Delayed') => runSkill(skill, { status }, page, () => 0);

it('reads a table into typed rows by heading and position', async () => {
  const { page, asked } = fakePage({
    visible: ['#table'],
    list: {
      headers,
      rows: [
        [' PO-3003 ', 'Delayed', '2027-01-08', '7'],
        ['PO-4117', 'Delayed', '', '4'],
      ],
      total: 2,
    },
  });
  expect(await run(page)).toEqual({
    outcome: 'completed',
    output: {
      orders: [
        { order_number: 'PO-3003', status: 'Delayed', items: 7 },
        { order_number: 'PO-4117', status: 'Delayed', items: 4 },
      ],
    },
    evidence: {
      source_url: 'https://portal.test/order-list',
      observed_at: '1970-01-01T00:00:00.000Z',
      checks: [
        { check: 'output.orders exists', passed: true },
        { check: 'every output.orders.status equals input.status', passed: true },
      ],
      rows_on_page: { orders: 2 },
    },
  });
  expect(asked).toEqual([3]);
});

it('keeps the row limit and records how many rows the page showed', async () => {
  const row = (n: number) => [`PO-${n}`, 'Delayed', '', '1'];
  const { page } = fakePage({
    visible: ['#table'],
    list: { headers, rows: [row(1), row(2), row(3)], total: 73 },
  });
  const result = await run(page);
  expect(result.output?.orders).toHaveLength(3);
  expect(result.evidence.rows_on_page).toEqual({ orders: 73 });
});

it('returns an empty list when the site says the list is empty', async () => {
  const { page } = fakePage({ visible: ['#none'] });
  const result = await run(page);
  expect(result).toMatchObject({ outcome: 'completed', output: { orders: [] } });
  expect(result.evidence.rows_on_page).toEqual({ orders: 0 });
});

const failure = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error) {
    if (error instanceof SkillRunError) return { code: error.code, message: error.message };
    throw error;
  }
  throw new Error('expected the run to fail');
};

it('fails when a row shows another status than the one asked for', async () => {
  const { page } = fakePage({
    visible: ['#table'],
    list: {
      headers,
      rows: [
        ['PO-1', 'Delayed', '', '1'],
        ['PO-2', 'Delivered', '', '1'],
      ],
      total: 2,
    },
  });
  expect(await failure(run(page))).toEqual({
    code: 'ASSERTION_FAILED',
    message:
      'The page may show the wrong record. A row in “Orders” on the page does not have the “status” that was entered as its “Delivery status”.',
  });
});

it('fails when a column heading is gone, without quoting the page', async () => {
  const { page } = fakePage({
    visible: ['#table'],
    list: { headers: ['Order', 'State'], rows: [['PO-1', 'Delayed']], total: 1 },
  });
  expect(await failure(run(page))).toEqual({
    code: 'SELECTOR_CHANGED',
    message: '“Orders” on the page has no “Order number” column. The page may have changed.',
  });
});

it('fails when a required cell is empty or a number is not a number', async () => {
  const { page } = fakePage({
    visible: ['#table'],
    list: { headers, rows: [['', 'Delayed', '', 'many']], total: 1 },
  });
  expect(await failure(run(page))).toEqual({
    code: 'OUTPUT_INVALID',
    message:
      'The page showed a value of the wrong kind. “Orders” row 1 “Order number”: required; “Orders” row 1 “Items”: expected integer.',
  });
});

it('fails when the element is not a table or list, or rows and "empty" both show', async () => {
  expect((await failure(run(fakePage({ visible: ['#table'], list: null }).page))).code).toBe(
    'SELECTOR_CHANGED',
  );
  const both = fakePage({
    visible: ['#table', '#none'],
    list: { headers, rows: [['PO-1', 'Delayed', '', '1']], total: 1 },
  });
  expect((await failure(run(both.page))).code).toBe('ASSERTION_FAILED');
});

it('says which list is missing when neither the table nor the empty message appears', async () => {
  expect(await failure(run(fakePage({ visible: [] }).page))).toEqual({
    code: 'SELECTOR_CHANGED',
    message:
      'The page showed no “Orders” for “Delayed”. Check that “Delayed” is written exactly as on the website. If the spelling is right, the page may have changed.',
  });
});
