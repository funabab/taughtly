import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, expect, test } from 'vitest';
import { SqlLoginStore } from './login-store.js';
import { NodeSqlDatabase } from './node.js';

const migrations = join(import.meta.dirname, '../../../../infrastructure/migrations/runs');
const PASSWORD = 'test-pass-7Hq2vX9mKe';
const USERNAME = 'buyer@northwind.example';
const ORIGIN = 'https://portal.test';
const key = (byte: number) => btoa(String.fromCharCode(...new Uint8Array(32).fill(byte)));

let db: NodeSqlDatabase;
let store: SqlLoginStore;
beforeEach(() => {
  db = new NodeSqlDatabase();
  db.exec(readFileSync(join(migrations, '0004_stored_logins.sql'), 'utf8'));
  store = new SqlLoginStore(db, key(7));
});

test('stores a login encrypted and opens it only for its site and origin', async () => {
  const saved = await store.save(
    't1',
    ORIGIN,
    { username: USERNAME, password: PASSWORD },
    'admin-1',
  );
  expect(saved.login_ref).toMatch(/^login_[a-z0-9]{26}$/);
  expect(JSON.stringify(saved)).not.toContain(PASSWORD);
  expect(JSON.stringify(saved)).not.toContain(USERNAME);

  // Nothing readable at rest.
  const [rows] = await db.batch([{ sql: 'SELECT * FROM stored_logins', params: [] }]);
  const raw = Buffer.from(JSON.stringify(rows, (_, v) => (v instanceof Uint8Array ? [...v] : v)));
  for (const row of rows ?? []) {
    for (const value of Object.values(row)) {
      const text =
        value instanceof Uint8Array ? Buffer.from(value).toString('latin1') : String(value);
      expect(text).not.toContain(PASSWORD);
      expect(text).not.toContain(USERNAME);
    }
  }
  expect(raw.toString()).not.toContain(PASSWORD);

  expect(await store.open('t1', saved.login_ref, ORIGIN)).toEqual({
    username: USERNAME,
    password: PASSWORD,
  });
  expect(await store.open('t2', saved.login_ref, ORIGIN)).toBeNull();
  expect(await store.open('t1', saved.login_ref, 'https://other.test')).toBeNull();
  // Another key cannot open it.
  expect(await new SqlLoginStore(db, key(8)).open('t1', saved.login_ref, ORIGIN)).toBeNull();
});

test('a ciphertext moved to another site does not open', async () => {
  const a = await store.save('t1', ORIGIN, { username: USERNAME, password: PASSWORD }, 'admin-1');
  await store.save('t2', ORIGIN, { username: 'x', password: 'other-password' }, 'admin-2');
  await db.batch([
    {
      sql: `UPDATE stored_logins SET tenant_id = 't2', origin = ?1 WHERE tenant_id = 't1'`,
      params: ['https://moved.test'],
    },
  ]);
  expect(await store.open('t2', a.login_ref, 'https://moved.test')).toBeNull();
});

test('storing again for the same origin keeps the reference; delete removes every copy', async () => {
  const first = await store.save('t1', ORIGIN, { username: USERNAME, password: 'old-one' }, 'a');
  const second = await store.save('t1', ORIGIN, { username: USERNAME, password: PASSWORD }, 'a');
  expect(second.login_ref).toBe(first.login_ref);
  expect(await store.list('t1')).toHaveLength(1);
  expect((await store.open('t1', first.login_ref, ORIGIN))?.password).toBe(PASSWORD);

  expect(await store.remove('t2', first.login_ref)).toBe(false);
  expect(await store.remove('t1', first.login_ref)).toBe(true);
  expect(await store.open('t1', first.login_ref, ORIGIN)).toBeNull();
  const [rows] = await db.batch([{ sql: 'SELECT COUNT(*) AS n FROM stored_logins', params: [] }]);
  expect(rows?.[0]?.n).toBe(0);
});

test('a key of the wrong size is refused', async () => {
  const bad = new SqlLoginStore(db, btoa('short'));
  await expect(bad.list('t1')).resolves.toEqual([]);
  await expect(
    bad.save('t1', ORIGIN, { username: USERNAME, password: PASSWORD }, 'a'),
  ).rejects.toThrow('LOGIN_KEY must be 32 bytes');
});
