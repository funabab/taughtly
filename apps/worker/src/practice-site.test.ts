import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import site from '../../../examples/supplier-portal/src/index.js';

const get = (path: string) => site.fetch(new Request(`https://supplier-demo.devfunsho.me${path}`));

it('keeps the /orders lookup that judges use byte for byte as it was', async () => {
  // Hashes of body and headers, taken before the order list page was added (ADR 0015).
  const before: Record<string, string> = {
    '/orders': '53c85dbbd89dc53f965ceb01581f21ea82a640e851b05bc1ae4688353e8abbdc',
    '/orders?number=PO-3003': '531312d9f9fbd65f90a38d7d6f7a4174ea2ce3e921b8c89a876d60c75f02e1df',
    '/orders?number=PO-9999': '81f7ff6caf69e90fd33f1a6e1b30e4ff980a2ae6e358e057c0059243dbfcd464',
  };
  for (const [path, hash] of Object.entries(before)) {
    const response = await get(path);
    const text = (await response.text()) + JSON.stringify([...response.headers]);
    expect(createHash('sha256').update(text).digest('hex'), path).toBe(hash);
  }
});

const orderNumbers = async (path: string) => {
  const html = await (await get(path)).text();
  return [...html.matchAll(/<tr><td>(PO-\d+)<\/td>/g)].map(([, number]) => number);
};

it('lists every order, or only those with the chosen delivery status', async () => {
  expect(await orderNumbers('/order-list')).toHaveLength(12);
  expect(await orderNumbers('/order-list?status=Delayed')).toEqual([
    'PO-3003',
    'PO-4117',
    'PO-4131',
    'PO-4166',
  ]);
  const html = await (await get('/order-list?status=Delayed')).text();
  expect(html).toContain('<option selected>Delayed</option>');
  expect(html).toContain('<tr><td>PO-3003</td><td>Delayed</td><td>2027-01-08</td><td>7</td></tr>');
  expect(await orderNumbers('/test/many-orders')).toHaveLength(73);
});

it('shows every order for a status it does not know, without echoing it', async () => {
  expect(await orderNumbers('/order-list?status=Lost')).toHaveLength(12);
  const html = await (await get('/order-list?status=<b>')).text();
  expect(html).not.toContain('<b>');
});
