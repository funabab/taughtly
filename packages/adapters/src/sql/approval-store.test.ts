import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, expect, test } from 'vitest';
import { SqlApprovalStore } from './approval-store.js';
import { NodeSqlDatabase } from './node.js';

const migrations = join(import.meta.dirname, '../../../../infrastructure/migrations/runs');
const schema = readdirSync(migrations)
  .filter((file) => file.endsWith('.sql'))
  .sort()
  .map((file) => readFileSync(join(migrations, file), 'utf8'))
  .join('\n');

let db: NodeSqlDatabase;
let store: SqlApprovalStore;
beforeEach(() => {
  db = new NodeSqlDatabase();
  db.exec(schema);
  store = new SqlApprovalStore(db);
});

const approval = (approvalId: string, ttlMs = 15 * 60_000) => ({
  tenantId: 't1',
  approvalId,
  approvalHash: 'h'.repeat(64),
  approverAccountId: 'person-1',
  skillId: 'delivery-update',
  versionId: 'v1',
  contractHash: 'c'.repeat(64),
  planJson: '{}',
  ttlMs,
});

test('an approval binds to exactly one run, once', async () => {
  const created = await store.create(approval('a1'));
  expect(created.expiresAt - created.createdAt).toBe(15 * 60_000);
  expect(await store.use('t1', 'a1', 'h'.repeat(64), 'run-1')).toBe(true);
  expect(await store.use('t1', 'a1', 'h'.repeat(64), 'run-2')).toBe(false);
  expect((await store.get('t1', 'a1'))?.runId).toBe('run-1');
});

test('another hash, another tenant or an expired approval cannot be used', async () => {
  await store.create(approval('a1'));
  expect(await store.use('t1', 'a1', 'x'.repeat(64), 'run-1')).toBe(false);
  expect(await store.use('t2', 'a1', 'h'.repeat(64), 'run-1')).toBe(false);
  await store.create(approval('a2', -1));
  expect((await store.get('t1', 'a2'))?.expired).toBe(true);
  expect(await store.use('t1', 'a2', 'h'.repeat(64), 'run-1')).toBe(false);
});

test('unused approvals are deleted a day after they expire, used ones are kept', async () => {
  await store.create(approval('old', -2 * 24 * 60 * 60_000));
  await store.create(approval('fresh'));
  expect(await store.purgeUnused()).toBe(1);
  expect(await store.get('t1', 'old')).toBeNull();
  expect(await store.get('t1', 'fresh')).not.toBeNull();
});
