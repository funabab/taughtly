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
    signIn: async () => ({ kind: 'signed_in' }),
    readList: async () => null,
    blockedRequests: () => [],
    value: async () => '',
    formTarget: async () => null,
    allowSubmit: () => {},
    waitForSubmit: async () => ({ sent: false, status: null }),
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

const titled = structuredClone(skill);
titled.input_schema.properties.order_id = { type: 'string', title: 'Order number' };
Object.assign(titled.output_schema.properties, {
  order_id: { type: 'string', title: 'Order number' },
  status: { type: 'string', title: 'Delivery status' },
});
async function failure(page: SkillPagePort, contract = titled, order_id = '1001') {
  const error = await runSkill(contract, { order_id }, page).catch((thrown) => thrown);
  // Step IDs, field names and page text mean nothing to the reader, or must not leave the run.
  expect(error.message).not.toMatch(/\bs\d\b|order_id|#|No order/);
  return error.message;
}

test('missing results name what is missing and repeat the value, without saying it does not exist', async () => {
  expect(await failure(fakePage({ '#other': ['No order matches 1001.'] }))).toBe(
    'The page showed no “Order number”, “Delivery status” or “items” for “1001”. ' +
      'Check that “1001” is written exactly as on the website. If the spelling is right, the page may have changed.',
  );
  // Only what is really missing.
  expect(await failure(fakePage({ '#id': ['1001'], '#items': ['3'] }))).toContain(
    'no “Delivery status” for “1001”',
  );
  expect(await failure(fakePage({}), titled, `a\n${'b'.repeat(500)}`)).toMatch(/for “a b{77}…”/);
});

test('other failures are plain too', async () => {
  const twice = { ...good, '#status': ['Delivered', 'In transit'] };
  expect(await failure(fakePage(twice))).toBe(
    'The page showed “Delivery status” 2 times, so the skill can’t tell which one to use.',
  );
  expect(await failure(fakePage(good))).toBe(
    'The page may show the wrong record. “Order number” on the page is not the same as the “Order number” that was entered.',
  );
  expect(await failure(fakePage({ ...good, '#items': ['x'] }))).toBe(
    'The page showed a value of the wrong kind. “items”: expected integer.',
  );
  const renamed = structuredClone(titled);
  renamed.nodes[1] = {
    id: 's2',
    op: 'fill',
    locator: { role: 'textbox', name: 'Order' },
    value: { ref: 'input.order_id' },
  };
  // Nothing was entered yet, so the value cannot be the reason.
  expect(await failure(fakePage(good), renamed)).toBe(
    'The page showed no “Order” field. The page may have changed since this skill was made.',
  );
});

const writeSkill = skillContractSchema.parse({
  ...skill,
  skill_id: 'delivery-update',
  title: 'Request a delivery update',
  input_schema: {
    type: 'object',
    required: ['order_id', 'note'],
    properties: { order_id: { type: 'string' }, note: { type: 'string' } },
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
    { id: 's3', op: 'fill', locator: { label: 'Message' }, value: { ref: 'input.note' } },
    { id: 's4', op: 'click', locator: css('#go'), declared_effect: 'submit' },
    { id: 's5', op: 'extract', mapping: { reference: css('#ref') } },
  ],
  assertions: [{ op: 'exists', value: { ref: 'output.reference' } }],
});
const values = { order_id: 'PO-3003', note: 'Please send a new date' };
const target = {
  method: 'post',
  url: 'https://portal.test/updates',
  enctype: 'application/x-www-form-urlencoded',
  hasFile: false,
  hasPayment: false,
};

function writePage(overrides: Partial<SkillPagePort> = {}) {
  const filled: Record<string, string> = {};
  let allowed: { method: string; url: string } | null = null;
  let sent = false;
  const page = fakePage(
    { '#ref': ['UPD-1234'] },
    {
      fill: async (l, v) => {
        if ('label' in l) filled[l.label] = String(v);
      },
      value: async (l) => ('label' in l ? (filled[l.label] ?? '') : ''),
      formTarget: async () => target,
      allowSubmit: (request) => {
        allowed = request;
      },
      waitForSubmit: async () => ({ sent, status: sent ? 200 : null }),
      ...overrides,
    },
  );
  const { count, waitForAny, click } = page;
  // Form fields are found by label, which the plain fake page does not know.
  page.count = async (l) => ('label' in l ? 1 : count(l));
  page.waitForAny = async (ls) => (ls.some((l) => 'label' in l) ? 0 : waitForAny(ls));
  page.click = async (l) => {
    // Only the gate decides whether the form goes out.
    if (allowed?.url === target.url) sent = true;
    await click(l);
  };
  return page;
}

test('a write skill submits only in submit mode, with proof taken just before', async () => {
  const order: string[] = [];
  const page = writePage();
  const result = await runSkill(writeSkill, values, page, {
    submit: 'submit',
    now: () => 0,
    beforeSubmit: async () => {
      order.push(`before, sent=${(await page.waitForSubmit()).sent}`);
    },
  });
  expect(order).toEqual(['before, sent=false']);
  expect(result).toMatchObject({
    outcome: 'completed',
    output: { reference: 'UPD-1234' },
    change: { submitted: true, request: 'POST /updates', status: 200 },
  });
});

test('a dry run checks the form and stops before sending', async () => {
  const page = writePage();
  const result = await runSkill(writeSkill, values, page, { submit: 'dry_run' });
  expect(result).toMatchObject({ outcome: 'dry_run', output: null });
  expect(result.change).toEqual({ submitted: false, request: 'POST /updates', status: null });
  expect((await page.waitForSubmit()).sent).toBe(false);
});

test('without an approved submit mode a write skill sends nothing', async () => {
  const page = writePage();
  await expect(runSkill(writeSkill, values, page)).rejects.toMatchObject({
    code: 'APPROVAL_REQUIRED',
  });
  expect((await page.waitForSubmit()).sent).toBe(false);
});

test.each<[string, Partial<SkillPagePort>, string]>([
  ['another page', { currentUrl: () => 'https://portal.test/other' }, 'EFFECT_MISMATCH'],
  ['a changed value', { value: async () => 'PO-9999' }, 'EFFECT_MISMATCH'],
  [
    'another request',
    { formTarget: async () => ({ ...target, url: 'https://portal.test/x' }) },
    'EFFECT_MISMATCH',
  ],
  ['a GET form', { formTarget: async () => ({ ...target, method: 'get' }) }, 'EFFECT_MISMATCH'],
  ['no form', { formTarget: async () => null }, 'EFFECT_MISMATCH'],
  [
    'a file field',
    { formTarget: async () => ({ ...target, hasFile: true }) },
    'UNSUPPORTED_OPERATION',
  ],
  [
    'a payment field',
    { formTarget: async () => ({ ...target, hasPayment: true }) },
    'UNSUPPORTED_OPERATION',
  ],
  ['a sign-in', { hasPasswordField: async () => true }, 'AUTH_REQUIRED'],
])('%s stops the run before anything is sent', async (_name, override, code) => {
  const page = writePage({
    ...override,
    currentUrl: override.currentUrl ?? (() => 'https://portal.test/updates'),
  });
  await expect(runSkill(writeSkill, values, page, { submit: 'submit' })).rejects.toMatchObject({
    code,
  });
  expect((await page.waitForSubmit()).sent).toBe(false);
});

test('a problem after the submit is an unknown outcome, never a plain failure', async () => {
  const page = writePage();
  const { count, waitForAny } = page;
  page.count = async (l) => ('css' in l && l.css === '#ref' ? 0 : count(l));
  page.waitForAny = async (ls) =>
    ls.some((l) => 'css' in l && l.css === '#ref') ? -1 : waitForAny(ls);
  await expect(runSkill(writeSkill, values, page, { submit: 'submit' })).rejects.toMatchObject({
    code: 'UNKNOWN_OUTCOME',
  });
});

test('a button that does not send the approved request is blocked', async () => {
  const page = writePage({ waitForSubmit: async () => ({ sent: false, status: null }) });
  await expect(runSkill(writeSkill, values, page, { submit: 'submit' })).rejects.toMatchObject({
    code: 'EFFECT_BLOCKED',
  });
});
