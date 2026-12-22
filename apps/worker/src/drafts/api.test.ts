import { expect, test, vi } from 'vitest';
import practiceSite from '../../../../examples/supplier-portal/src/index.js';

vi.mock('cloudflare:workers', () => ({ DurableObject: class {} }));
const { handleDrafts, makeDraft, readPage } = await import('./api.js');

// The practice site's own code answers, so no network is used. Its orders are invented.
const SITE = 'https://supplier-demo.devfunsho.me';
const practiceFetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
  practiceSite.fetch(new Request(input, init)),
) as unknown as typeof fetch;

const request = {
  page_url: `${SITE}/orders`,
  title: 'Order delivery status',
  intent: 'Look up the delivery status of an order.',
  inputs: [{ name: 'Order number', example: 'PO-2002' }],
  results: ['Delivery status'],
};

test('drafts the order lookup from the practice site with GETs only', async () => {
  const answer = await makeDraft(JSON.stringify(request), practiceFetch);
  expect(answer).toMatchObject({ ok: true, outcome: { status: 'draft' } });
  const calls = vi.mocked(practiceFetch).mock.calls;
  expect(calls.every(([, init]) => init?.method === 'GET' && init.redirect === 'manual')).toBe(
    true,
  );
});

test('refuses local and internal addresses before reading anything', async () => {
  const fetcher = vi.fn() as unknown as typeof fetch;
  for (const page_url of [
    'https://localhost/orders',
    'http://10.0.0.1/',
    'https://intranet.local/',
  ]) {
    const answer = await makeDraft(JSON.stringify({ ...request, page_url }), fetcher);
    expect(answer).toMatchObject({ ok: true, outcome: { status: 'needs_answers' } });
  }
  expect(fetcher).not.toHaveBeenCalled();
});

test('rejects a request without an example value', async () => {
  const answer = await makeDraft(
    JSON.stringify({ ...request, inputs: [{ name: 'Order number', example: '' }] }),
    practiceFetch,
  );
  expect(answer).toMatchObject({ ok: false, error: { code: 'INPUT_INVALID' } });
});

test('follows a redirect on the same site and refuses one to another site', async () => {
  // The practice site sends / to /orders, and /test/moved to example.com.
  expect(await readPage(`${SITE}/`, SITE, practiceFetch)).toMatchObject({ ok: true });
  expect(await readPage(`${SITE}/test/moved`, SITE, practiceFetch)).toEqual({
    ok: false,
    reason: 'it sends visitors to another site.',
  });
});

test('refuses anything that is not a web page', async () => {
  const fetcher = (async () =>
    new Response('{}', { headers: { 'content-type': 'application/json' } })) as typeof fetch;
  expect(await readPage(`${SITE}/data`, SITE, fetcher)).toEqual({
    ok: false,
    reason: 'the address is not a web page.',
  });
});

test('needs a valid Forge token', async () => {
  const response = await handleDrafts(
    new Request('https://worker.example/v1/drafts', { method: 'POST', body: '{}' }),
    { FORGE_APP_ID: 'app' } as Env,
  );
  expect(response.status).toBe(401);
});
