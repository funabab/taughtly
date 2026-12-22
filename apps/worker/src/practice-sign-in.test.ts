import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import site from '../../../examples/supplier-portal/src/index.js';

/** The practice site's own made-up demo values, from its wrangler.jsonc. */
const config = readFileSync(
  join(import.meta.dirname, '../../../examples/supplier-portal/wrangler.jsonc'),
  'utf8',
);
const value = (name: string) => new RegExp(`"${name}": "([^"]+)"`).exec(config)?.[1] ?? '';
const env = {
  DEMO_USERNAME: value('DEMO_USERNAME'),
  DEMO_PASSWORD: value('DEMO_PASSWORD'),
  SESSION_SIGNING_KEY: value('SESSION_SIGNING_KEY'),
};
const ORIGIN = 'https://supplier-demo.devfunsho.me';
const get = (path: string, headers: Record<string, string> = {}) =>
  site.fetch(new Request(`${ORIGIN}${path}`, { headers }), env);
const post = (path: string, form: Record<string, string>) =>
  site.fetch(
    new Request(`${ORIGIN}${path}`, {
      method: 'POST',
      body: new URLSearchParams(form),
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
    }),
    env,
  );

it('keeps the /orders lookup that judges use byte for byte as it was', async () => {
  // Hashes of body and headers, taken before the sign-in pages were added (ADR 0017).
  const before: Record<string, string> = {
    '/orders': '53c85dbbd89dc53f965ceb01581f21ea82a640e851b05bc1ae4688353e8abbdc',
    '/orders?number=PO-1001': 'b862e5e5359ec9ea640876932803b7f16f14327aae6463d3a8334723e56727d2',
    '/orders?number=PO-3003': '531312d9f9fbd65f90a38d7d6f7a4174ea2ce3e921b8c89a876d60c75f02e1df',
    '/orders?number=PO-9999': '81f7ff6caf69e90fd33f1a6e1b30e4ff980a2ae6e358e057c0059243dbfcd464',
  };
  for (const [path, hash] of Object.entries(before)) {
    const response = await get(path);
    const text = (await response.text()) + JSON.stringify([...response.headers]);
    expect(createHash('sha256').update(text).digest('hex'), path).toBe(hash);
  }
});

it('shows open invoices only after a sign-in, with a short session cookie', async () => {
  expect(env.DEMO_PASSWORD.length).toBeGreaterThanOrEqual(16);
  const anonymous = await get('/account');
  expect(anonymous.status).toBe(303);
  expect(anonymous.headers.get('location')).toBe(`${ORIGIN}/sign-in`);

  const form = await (await get('/sign-in')).text();
  expect(form).toContain('type="password"');
  expect(form).not.toContain(env.DEMO_PASSWORD);

  const wrong = await post('/sign-in', { username: env.DEMO_USERNAME, password: 'nope' });
  expect(wrong.status).toBe(401);
  expect(wrong.headers.get('set-cookie')).toBeNull();

  const right = await post('/sign-in', {
    username: env.DEMO_USERNAME,
    password: env.DEMO_PASSWORD,
  });
  expect(right.status).toBe(303);
  const cookie = right.headers.get('set-cookie') ?? '';
  expect(cookie).toMatch(/Max-Age=600; Path=\/; HttpOnly; Secure; SameSite=Lax/);
  expect(cookie).not.toContain(env.DEMO_PASSWORD);

  const account = await get('/account', { cookie: cookie.split(';')[0] ?? '' });
  const html = await account.text();
  expect(account.status).toBe(200);
  expect(html).toContain('Your open invoices');
  expect(html).toContain('data-testid="first-open-invoice">INV-7001<');
  expect(html).not.toContain(env.DEMO_PASSWORD);

  // An altered cookie is not a session.
  const forged = await get('/account', { cookie: `${cookie.split(';')[0]}x` });
  expect(forged.status).toBe(303);
});

it('has practice pages for what needs a person', async () => {
  const sso = await (await get('/test/single-sign-on/sign-in')).text();
  expect(sso).toContain('Continue with Google');
  expect(sso).not.toContain('type="password"');
  const remember = await (await get('/test/remember-me/sign-in')).text();
  expect(remember).toMatch(/name="remember" required/);
  const code = await post('/test/two-factor/sign-in', {
    username: env.DEMO_USERNAME,
    password: env.DEMO_PASSWORD,
  });
  expect(await code.text()).toContain('autocomplete="one-time-code"');
});
