import type { DescribedSkill, DescribeOutcome } from '@taughtly/contracts';
import { skillContractSchema } from '@taughtly/skill-schema';
import { describe, expect, test } from 'vitest';
import practiceSite from '../../../examples/supplier-portal/src/index.js';
import { draftFromDescription, NO_MATCH_PROBE, type PageReader } from './index.js';

// The practice site's own code serves these pages, so no network is used. Its orders are invented.
const SITE = 'https://supplier-demo.devfunsho.me';

function practiceReader(seen: string[] = []): PageReader {
  return async (url) => {
    seen.push(url);
    const response = await practiceSite.fetch(new Request(url));
    if (!response.ok) return { ok: false, reason: `the site answered ${response.status}` };
    return { ok: true, html: await response.text() };
  };
}

/** Serves fixed pages by path and query. */
function fixedReader(pages: Record<string, string>): PageReader {
  return async (url) => {
    const { pathname, search } = new URL(url);
    const html = pages[pathname + search] ?? pages[pathname];
    return html === undefined ? { ok: false, reason: 'not found' } : { ok: true, html };
  };
}

const orderLookup: DescribedSkill = {
  page_url: `${SITE}/orders`,
  title: 'Order delivery status',
  intent: 'Look up the delivery status of an order by its order number.',
  inputs: [{ name: 'order number', example: 'PO-2002' }],
  results: ['delivery status'],
};

function draftOf(outcome: DescribeOutcome) {
  if (outcome.status !== 'draft') throw new Error(`expected a draft: ${outcome.missing}`);
  return skillContractSchema.parse({ ...outcome.contract, skill_id: 'x', version_id: 'v1' });
}

describe('draftFromDescription on the practice site', () => {
  test('makes the same steps a recording would, from labels on the page', async () => {
    const seen: string[] = [];
    const outcome = await draftFromDescription(orderLookup, practiceReader(seen));
    const contract = draftOf(outcome);

    expect(seen).toEqual([
      `${SITE}/orders`,
      `${SITE}/orders?number=PO-2002`,
      `${SITE}/orders?number=${NO_MATCH_PROBE}`,
    ]);
    expect(contract.allowed_origins).toEqual([SITE]);
    expect(contract.effect).toBe('read_only');
    expect(contract.input_schema.properties).toEqual({
      order_number: { type: 'string', title: 'Order number', minLength: 1 },
    });
    expect(contract.nodes).toEqual([
      { id: 's1', op: 'navigate', path: '/orders' },
      {
        id: 's2',
        op: 'fill',
        locator: { label: 'Order number' },
        value: { ref: 'input.order_number' },
      },
      {
        id: 's3',
        op: 'click',
        locator: { role: 'button', name: 'Find order' },
        declared_effect: 'lookup',
      },
      {
        id: 's4',
        op: 'extract',
        mapping: {
          delivery_status: { test_id: 'order-status' },
          order_number: { test_id: 'order-id' },
        },
        not_found: { test_id: 'no-order' },
      },
    ]);
    expect(contract.assertions).toContainEqual({
      op: 'equal',
      left: { ref: 'output.order_number' },
      right: { ref: 'input.order_number' },
    });
  });

  test('never copies the example or its result into the skill', async () => {
    const outcome = await draftFromDescription(orderLookup, practiceReader());
    const text = JSON.stringify(outcome);
    expect(text).not.toContain('PO-2002');
    expect(text).not.toContain('In transit');
  });

  test('finds results named in other words, and several at once', async () => {
    const outcome = await draftFromDescription(
      {
        ...orderLookup,
        inputs: [{ name: "the order's PO number", example: 'PO-3003' }],
        results: ['status', 'expected delivery date', 'items'],
      },
      practiceReader(),
    );
    const contract = draftOf(outcome);
    expect(Object.keys(contract.output_schema.properties)).toEqual([
      'delivery_status',
      'expected_delivery',
      'items',
      'order_number',
    ]);
  });

  test('says what is missing instead of guessing a result', async () => {
    const outcome = await draftFromDescription(
      { ...orderLookup, results: ['tracking link'] },
      practiceReader(),
    );
    expect(outcome).toMatchObject({
      status: 'needs_answers',
      missing: ['The result for “PO-2002” has nothing labelled “tracking link”.'],
      page_shows: {
        fields: ['Order number'],
        results: ['Order number', 'Delivery status', 'Expected delivery', 'Items'],
      },
    });
  });

  test('says so when the example is not on the site', async () => {
    const outcome = await draftFromDescription(
      { ...orderLookup, inputs: [{ name: 'order number', example: 'PO-7777' }] },
      practiceReader(),
    );
    expect(outcome.status).toBe('needs_answers');
    expect(outcome.status === 'needs_answers' && outcome.missing[0]).toContain(
      'Check that “PO-7777” exists',
    );
  });

  test('refuses a form that searches with POST', async () => {
    const outcome = await draftFromDescription(
      { ...orderLookup, page_url: `${SITE}/test/post-search` },
      practiceReader(),
    );
    expect(outcome.status === 'needs_answers' && outcome.missing[0]).toContain('POST');
  });

  test('refuses a field the page does not have', async () => {
    const outcome = await draftFromDescription(
      { ...orderLookup, inputs: [{ name: 'customer email', example: 'a@b.example' }] },
      practiceReader(),
    );
    expect(outcome).toMatchObject({
      status: 'needs_answers',
      missing: [
        'No form on the page has one field for each of “customer email”. The page’s fields are “Order number”.',
      ],
    });
  });

  test('says when the page has no form', async () => {
    const outcome = await draftFromDescription(
      { ...orderLookup, page_url: `${SITE}/test/redesigned` },
      practiceReader(),
    );
    expect(outcome.status === 'needs_answers' && outcome.missing[0]).toContain('no form');
  });

  test('says when the page cannot be read', async () => {
    const outcome = await draftFromDescription(
      { ...orderLookup, page_url: `${SITE}/nowhere` },
      practiceReader(),
    );
    expect(outcome).toMatchObject({
      status: 'needs_answers',
      missing: ['Taughtly could not read the page: the site answered 404'],
    });
  });
});

describe('draftFromDescription on other page shapes', () => {
  const form = `<form action="/find"><label>Ticket <input name="t"></label><button>Search</button></form>`;

  test('reads a table row and points at a DOM ID', async () => {
    const outcome = await draftFromDescription(
      {
        ...orderLookup,
        page_url: 'https://help.example/find',
        inputs: [{ name: 'ticket', example: 'T-1' }],
        results: ['owner'],
      },
      fixedReader({
        '/find': form,
        '/find?t=T-1': `${form}<table><tr><th>Owner</th><td id="owner">Sam</td></tr></table>`,
        [`/find?t=${NO_MATCH_PROBE}`]: `${form}<div id="empty">Nothing found.</div>`,
      }),
    );
    const contract = draftOf(outcome);
    expect(contract.nodes[1]).toMatchObject({ locator: { label: 'Ticket' } });
    expect(contract.nodes.at(-1)).toEqual({
      id: 's4',
      op: 'extract',
      mapping: { owner: { css: '#owner' } },
      not_found: { css: '#empty' },
    });
  });

  test('refuses a value it cannot point at reliably', async () => {
    const outcome = await draftFromDescription(
      {
        ...orderLookup,
        page_url: 'https://help.example/find',
        inputs: [{ name: 'ticket', example: 'T-1' }],
        results: ['owner'],
      },
      fixedReader({
        '/find': form,
        '/find?t=T-1': `${form}<dl><dt>Owner</dt><dd>Sam</dd></dl>`,
      }),
    );
    expect(outcome.status === 'needs_answers' && outcome.missing[0]).toContain(
      '“Owner” has no test ID or ID',
    );
  });

  test('refuses two results that fit one name', async () => {
    const outcome = await draftFromDescription(
      {
        ...orderLookup,
        page_url: 'https://help.example/find',
        inputs: [{ name: 'ticket', example: 'T-1' }],
        results: ['date'],
      },
      fixedReader({
        '/find': form,
        '/find?t=T-1': `${form}<dl><dt>Opened date</dt><dd id="a">1 May</dd><dt>Closed date</dt><dd id="b">2 May</dd></dl>`,
      }),
    );
    expect(outcome.status === 'needs_answers' && outcome.missing[0]).toBe(
      '“date” matches more than one result: “Opened date”, “Closed date”.',
    );
  });

  test('says a scripted page may build its form in the browser', async () => {
    const outcome = await draftFromDescription(
      { ...orderLookup, page_url: 'https://app.example/' },
      fixedReader({ '/': '<div id="root"></div><script src="/app.js"></script>' }),
    );
    expect(outcome.status === 'needs_answers' && outcome.missing[0]).toContain('JavaScript');
  });

  test('stays on the page’s own site', async () => {
    const outcome = await draftFromDescription(
      { ...orderLookup, page_url: 'https://help.example/find' },
      fixedReader({
        '/find': `<form action="https://other.example/s"><label>Order number <input name="n"></label><button>Go</button></form>`,
      }),
    );
    expect(outcome.status === 'needs_answers' && outcome.missing[0]).toContain('another site');
  });

  test('refuses an address that is not https', async () => {
    const outcome = await draftFromDescription(
      { ...orderLookup, page_url: 'http://help.example/find' },
      fixedReader({}),
    );
    expect(outcome).toMatchObject({ missing: ['The page must use https.'] });
  });
});
