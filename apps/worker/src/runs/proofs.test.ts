import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { D1SqlDatabase } from '@taughtly/adapters/cloudflare';
import { SqlProofStore } from '@taughtly/adapters/sql';
import { expect, test } from 'vitest';
import { handleProof, PROOF_LINK_MS, readProofLink, signProofLink } from './proofs.js';

const KEY = 'test-signing-key';
const ref = { tenantId: 'ari:cloud:jira::site/1', runId: '11111111-2222-3333-4444-555555555555' };
const ORIGIN = 'https://runs.example';

/** D1's binding shape over Node's SQLite, enough for the adapter. */
function fakeD1() {
  const sqlite = new DatabaseSync(':memory:');
  const migrations = join(import.meta.dirname, '../../../../infrastructure/migrations/runs');
  for (const file of ['0001_run_state.sql', '0002_run_proofs.sql', '0003_change_approvals.sql']) {
    sqlite.exec(readFileSync(join(migrations, file), 'utf8'));
  }
  const d1 = {
    prepare: (sql: string) => ({ bind: (...params: never[]) => ({ sql, params }) }),
    batch: async (statements: { sql: string; params: never[] }[]) =>
      // D1 reads a BLOB back as an array of numbers.
      statements.map(({ sql, params }) => ({
        results: sqlite
          .prepare(sql)
          .all(...params)
          .map((row) =>
            Object.fromEntries(
              Object.entries(row).map(([k, v]) => [k, v instanceof Uint8Array ? Array.from(v) : v]),
            ),
          ),
      })),
  };
  return { d1 };
}

const tokenOf = (url: string) => url.slice(`${ORIGIN}/v1/proofs/`.length);

test('a signed link opens its own run until it expires, and nothing else', async () => {
  const now = Date.UTC(2026, 11, 22);
  const link = await signProofLink(KEY, ORIGIN, ref, now);
  expect(link.url).toMatch(/^https:\/\/runs\.example\/v1\/proofs\/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
  expect(link.expires_at).toBe(new Date(now + PROOF_LINK_MS).toISOString());
  const token = tokenOf(link.url);
  expect(await readProofLink(KEY, token, now)).toEqual({ ...ref, kind: 'after' });
  expect(await readProofLink(KEY, token, now + PROOF_LINK_MS - 1)).toEqual({
    ...ref,
    kind: 'after',
  });
  expect(await readProofLink(KEY, token, now + PROOF_LINK_MS)).toBeNull();
  expect(await readProofLink('another-key', token, now)).toBeNull();

  const [payload, signature] = token.split('.') as [string, string];
  const other = tokenOf((await signProofLink(KEY, ORIGIN, { ...ref, runId: 'other' }, now)).url);
  const [otherPayload] = other.split('.') as [string];
  for (const altered of [
    `${otherPayload}.${signature}`,
    `${payload}.${signature.slice(0, -2)}AA`,
    payload,
    `${token}.x`,
    '',
    '%%%.%%%',
  ]) {
    expect(await readProofLink(KEY, altered, now)).toBeNull();
  }
});

test('serves the picture privately, and the same 404 for every refusal', async () => {
  const { d1 } = fakeD1();
  const image = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
  const store = new SqlProofStore(new D1SqlDatabase(d1 as unknown as D1Database));
  await store.save(ref, { contentType: 'image/jpeg', image });
  const env = { DB: d1, PROOF_LINK_KEY: KEY } as unknown as Env;
  const get = (url: string, environment = env, method = 'GET') =>
    handleProof(new Request(url, { method }), environment);

  const { url } = await signProofLink(KEY, ORIGIN, ref);
  const ok = await get(url);
  expect(ok?.status).toBe(200);
  expect(ok?.headers.get('content-type')).toBe('image/jpeg');
  expect(ok?.headers.get('cache-control')).toBe('private, no-store');
  expect(ok?.headers.get('referrer-policy')).toBe('no-referrer');
  expect(ok?.headers.get('x-content-type-options')).toBe('nosniff');
  expect(new Uint8Array(await (ok as Response).arrayBuffer())).toEqual(image);

  const expired = await signProofLink(KEY, ORIGIN, ref, Date.now() - PROOF_LINK_MS - 1);
  const noPicture = await signProofLink(KEY, ORIGIN, { ...ref, runId: 'no-picture' });
  const otherTenant = await signProofLink(KEY, ORIGIN, { ...ref, tenantId: 'other' });
  const refusals = [
    await get(expired.url),
    await get(noPicture.url),
    await get(otherTenant.url),
    await get(`${url}x`),
    await get(`${ORIGIN}/v1/proofs/guess`),
    await get(url, { ...env, PROOF_LINK_KEY: '' }),
    await get(url, env, 'POST'),
  ];
  for (const refused of refusals) {
    expect(refused?.status).toBe(404);
    expect(await refused?.text()).toBe('Not found');
  }
  expect(await get(`${ORIGIN}/v1/runs`)).toBeNull();
});

test('a link to the page before a change opens that picture only', async () => {
  const now = Date.now();
  const before = await signProofLink(KEY, ORIGIN, ref, now, 'before');
  expect(await readProofLink(KEY, tokenOf(before.url), now)).toEqual({ ...ref, kind: 'before' });
  const after = await signProofLink(KEY, ORIGIN, ref, now);
  expect(before.url).not.toBe(after.url);
});
