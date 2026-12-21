import { type SkillPagePort, UnsupportedControlError } from '@taughtly/contracts';
import { type SkillLocator, skillContractSchema } from '@taughtly/skill-schema';
import { expect, test } from 'vitest';
import { runSkill } from './skill-runner.js';

const css = (value: string) => ({ css: value });
const skill = skillContractSchema.parse({
  schema_version: '1',
  skill_id: 'order-status',
  version_id: 'v1',
  title: 'Order status',
  intent: 'Look up an order',
  input_schema: {
    type: 'object',
    required: ['order_id'],
    properties: { order_id: { type: 'string' } },
  },
  output_schema: {
    type: 'object',
    required: ['order_id', 'status', 'items'],
    properties: {
      order_id: { type: 'string' },
      status: { type: 'string' },
      items: { type: 'integer' },
    },
  },
  allowed_origins: ['https://portal.test'],
  effect: 'read_only',
  nodes: [
    { id: 's1', op: 'navigate', path: '/orders' },
    { id: 's2', op: 'fill', locator: css('#q'), value: { ref: 'input.order_id' } },
    { id: 's3', op: 'click', locator: css('#go'), declared_effect: 'lookup' },
    {
      id: 's4',
      op: 'extract',
      mapping: { order_id: css('#id'), status: css('#status'), items: css('#items') },
      not_found: css('#none'),
    },
  ],
  assertions: [
    { op: 'equal', left: { ref: 'output.order_id' }, right: { ref: 'input.order_id' } },
    { op: 'one_of', value: { ref: 'output.status' }, allowed: ['Delivered', 'In transit'] },
  ],
});

function fakePage(after: Record<string, string[]>, options: Partial<SkillPagePort> = {}) {
  let elements: Record<string, string[]> = { '#q': [''], '#go': [''] };
  let url = 'about:blank';
  const get = (l: SkillLocator) => elements['css' in l ? l.css : ''] ?? [];
  const page: SkillPagePort = {
    goto: async (to) => {
      url = to;
      return { status: 200, blocked: false };
    },
    currentUrl: () => url,
    fill: async () => {},
    click: async () => {
      elements = after;
      url = 'https://portal.test/orders?number=secret';
    },
    waitForAny: async (locators) => locators.findIndex((l) => get(l).length > 0),
    count: async (l) => get(l).length,
    text: async (l) => get(l)[0] ?? '',
    hasPasswordField: async () => false,
    blockedRequests: () => [],
    ...options,
  };
  return page;
}
const good = { '#id': [' PO-1 '], '#status': ['Delivered'], '#items': ['3'] };
const run = (page: SkillPagePort) => runSkill(skill, { order_id: 'PO-1' }, page, () => 0);

test('returns typed, verified output and strips the query from evidence', async () => {
  expect(await run(fakePage(good))).toEqual({
    outcome: 'completed',
    output: { order_id: 'PO-1', status: 'Delivered', items: 3 },
    evidence: {
      source_url: 'https://portal.test/orders',
      observed_at: '1970-01-01T00:00:00.000Z',
      checks: [
        { check: 'output.order_id equals input.order_id', passed: true },
        { check: 'output.status is an expected value', passed: true },
      ],
    },
  });
});

test('a record that does not exist is a verified negative result', async () => {
  expect(await run(fakePage({ '#none': ['No order'] }))).toMatchObject({
    outcome: 'not_found',
    output: null,
  });
});

test.each([
  ['wrong record', { ...good, '#id': ['PO-2'] }, 'ASSERTION_FAILED'],
  ['unexpected status', { ...good, '#status': ['???'] }, 'ASSERTION_FAILED'],
  ['record and not-found together', { ...good, '#none': ['No order'] }, 'ASSERTION_FAILED'],
  ['bad number', { ...good, '#items': ['three'] }, 'OUTPUT_INVALID'],
  ['missing field', { '#id': ['PO-1'], '#items': ['3'] }, 'SELECTOR_CHANGED'],
  ['two matches', { ...good, '#status': ['Delivered', 'In transit'] }, 'SELECTOR_CHANGED'],
  ['empty page', {}, 'SELECTOR_CHANGED'],
])('%s is never a success', async (_name, elements, code) => {
  await expect(run(fakePage(elements))).rejects.toMatchObject({ code });
});

test('stops when the site leaves the allowed origins', async () => {
  const moved = fakePage(good, { currentUrl: () => 'https://evil.test/' });
  await expect(run(moved)).rejects.toMatchObject({ code: 'DOMAIN_BLOCKED' });
  const blocked = fakePage(good, { goto: async () => ({ status: 403, blocked: true }) });
  await expect(run(blocked)).rejects.toMatchObject({ code: 'DOMAIN_BLOCKED' });
  const outside = structuredClone(skill);
  outside.nodes[0] = { id: 's1', op: 'navigate', path: '//evil.test/x' };
  await expect(runSkill(outside, { order_id: 'x' }, fakePage(good))).rejects.toMatchObject({
    code: 'DOMAIN_BLOCKED',
  });
});

test('reports a sign-in page as such', async () => {
  const page = fakePage({}, { hasPasswordField: async () => true });
  await expect(run(page)).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });
});

test('a blocked write fails the run even when the page looks right', async () => {
  const page = fakePage(good, { blockedRequests: () => ['POST /orders/1/cancel'] });
  await expect(run(page)).rejects.toMatchObject({ code: 'EFFECT_BLOCKED' });
});

test('a control that cannot take the value is a typed failure', async () => {
  const page = fakePage(good, {
    fill: async () => {
      throw new UnsupportedControlError('The list has no option "PO-1".');
    },
  });
  await expect(run(page)).rejects.toMatchObject({ code: 'UNSUPPORTED_OPERATION' });
});
