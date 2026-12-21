import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, expect, test } from 'vitest';
import { NodeSqlDatabase } from './node.js';
import { SqlRunCoordinator } from './run-coordinator.js';

const schema = readFileSync(
  join(import.meta.dirname, '../../../../infrastructure/migrations/runs/0001_run_state.sql'),
  'utf8',
);
const request = {
  tenantId: 't1',
  principalId: 'p1',
  skillId: 's1',
  skillVersion: 'v1',
  operation: 'run',
  idempotencyKey: 'key-0001',
  requestHash: 'h1',
  contractHash: 'c1',
  payload: { a: 1 },
  deadlineMs: 60_000,
};
const effect = { effectKey: 'e1', effectHash: 'eh', resourceKey: 'conn:R1:create', settleMs: 1000 };

let db: NodeSqlDatabase;
let runs: SqlRunCoordinator;
beforeEach(() => {
  db = new NodeSqlDatabase();
  db.exec(schema);
  runs = new SqlRunCoordinator(db);
});

async function start(key = 'key-0001', ttlMs = 30_000) {
  const accepted = await runs.accept({ ...request, idempotencyKey: key });
  if (accepted.kind !== 'created') throw new Error(accepted.kind);
  const acquired = await runs.acquire(accepted.run, 'w1', ttlMs);
  if (acquired.kind !== 'acquired') throw new Error(acquired.kind);
  return acquired.lease;
}
const expireLease = () => db.exec('UPDATE runs SET lease_expires_at = 1');

test('one run per idempotency key, and a changed request conflicts', async () => {
  const results = await Promise.all(Array.from({ length: 10 }, () => runs.accept(request)));
  expect(results.filter((r) => r.kind === 'created')).toHaveLength(1);
  expect(results.filter((r) => r.kind === 'existing')).toHaveLength(9);
  expect(await runs.pendingOutbox(50)).toHaveLength(1);
  expect((await runs.accept({ ...request, requestHash: 'other' })).kind).toBe('conflict');
  expect((await runs.accept({ ...request, tenantId: 't2' })).kind).toBe('created');
});

test('open-run quota is per tenant', async () => {
  runs = new SqlRunCoordinator(db, { maxOpenPerTenant: 1 });
  await runs.accept(request);
  expect((await runs.accept({ ...request, idempotencyKey: 'key-0002' })).kind).toBe('quota');
  expect((await runs.accept(request)).kind).toBe('existing');
});

test('one lease at a time, and a superseded worker can change nothing', async () => {
  const old = await start();
  expect((await runs.acquire(old, 'w2', 1000)).kind).toBe('busy');
  expireLease();
  const next = await runs.acquire(old, 'w2', 30_000);
  expect(next.kind).toBe('acquired');
  expect(await runs.renew(old, 1000)).toBe(false);
  expect(await runs.checkpoint(old, 1)).toBe(false);
  expect(await runs.finish(old, { status: 'succeeded' })).toBe(false);
  expect((await runs.claimEffect(old, effect)).kind).toBe('lease_lost');
  if (next.kind !== 'acquired') return;
  expect(await runs.finish(next.lease, { status: 'succeeded', output: { x: 1 } })).toBe(true);
  expect(await runs.finish(next.lease, { status: 'failed' })).toBe(false);
  expect((await runs.get(old))?.output).toEqual({ x: 1 });
});

test('tenant concurrency cap', async () => {
  await start('key-0001');
  await start('key-0002');
  const third = await runs.accept({ ...request, idempotencyKey: 'key-0003' });
  if (third.kind !== 'created') throw new Error(third.kind);
  expect((await runs.acquire(third.run, 'w', 1000)).kind).toBe('busy');
});

test('an effect is claimed once and an unresolved write blocks success', async () => {
  const lease = await start();
  expect((await runs.claimEffect(lease, effect)).kind).toBe('claimed');
  expect(await runs.claimEffect(lease, effect)).toMatchObject({
    kind: 'existing',
    effect: { status: 'claimed', settled: false },
  });
  expect(await runs.finish(lease, { status: 'succeeded' })).toBe(false);
  expect(await runs.settleEffect(lease, 'e1', { status: 'confirmed', externalId: 'X' })).toBe(true);
  expect(await runs.settleEffect(lease, 'e1', { status: 'absent' })).toBe(false);
  expect(await runs.finish(lease, { status: 'succeeded' })).toBe(true);
});

test('resource lock: another run waits, and an unknown write keeps the resource closed', async () => {
  const a = await start('key-0001');
  const b = await start('key-0002');
  expect(await runs.claimEffect(a, effect)).toEqual({ kind: 'claimed', resourceFence: 1 });
  expect((await runs.claimEffect(b, effect)).kind).toBe('resource_locked');
  db.exec('UPDATE resource_locks SET expires_at = 0');
  expect((await runs.claimEffect(b, effect)).kind).toBe('resource_locked');
  await runs.settleEffect(a, 'e1', { status: 'unknown' });
  expect((await runs.claimEffect(b, effect)).kind).toBe('resource_locked');
  await runs.settleEffect(a, 'e1', { status: 'confirmed', externalId: 'X' });
  expect(await runs.claimEffect(b, effect)).toEqual({ kind: 'claimed', resourceFence: 2 });
});

test('an effect proven absent can be claimed again', async () => {
  const lease = await start();
  await runs.claimEffect(lease, effect);
  await runs.settleEffect(lease, 'e1', { status: 'absent' });
  expect((await runs.claimEffect(lease, effect)).kind).toBe('claimed');
});

test('a wait resumes once, only with the right token and subject', async () => {
  const lease = await start();
  await runs.markSent((await runs.pendingOutbox(9)).map((m) => m.id));
  const wait = { status: 'waiting_approval', tokenHash: 'th', subject: 'eh', ttlMs: 9000 } as const;
  expect(await runs.wait(lease, wait)).toBe(true);
  expect((await runs.acquire(lease, 'w', 1000)).kind).toBe('not_runnable');
  const good = { tokenHash: 'th', subject: 'eh', granted: true };
  expect(await runs.resume(lease, { ...good, tokenHash: 'bad' })).toBe(false);
  expect(await runs.resume(lease, { ...good, subject: 'other' })).toBe(false);
  expect(await runs.resume({ ...lease, tenantId: 't2' }, good)).toBe(false);
  const results = await Promise.all([runs.resume(lease, good), runs.resume(lease, good)]);
  expect(results.filter(Boolean)).toHaveLength(1);
  expect(await runs.pendingOutbox(9)).toHaveLength(1);
  const again = await runs.acquire(lease, 'w', 30_000);
  if (again.kind !== 'acquired') throw new Error(again.kind);
  expect(await runs.takeDecision(again.lease, 'eh')).toBe('granted');
  expect(await runs.takeDecision(again.lease, 'eh')).toBe('none');
});

test('recovery requeues a crash, expires a wait and never hides an unknown write', async () => {
  const crashed = await start('key-0001');
  expireLease();
  const waiting = await start('key-0002');
  await runs.wait(waiting, {
    status: 'waiting_input',
    tokenHash: 't',
    subject: 's',
    ttlMs: -1,
  });
  expect(await runs.recover({ stallMs: 60_000 })).toEqual({ requeued: 1, expired: 1 });
  expect((await runs.get(crashed))?.status).toBe('queued');
  expect((await runs.get(waiting))?.status).toBe('timed_out');
  expect(await runs.recover({ stallMs: 60_000 })).toEqual({ requeued: 0, expired: 0 });

  const next = await runs.acquire(crashed, 'w', 30_000);
  if (next.kind !== 'acquired') throw new Error(next.kind);
  await runs.claimEffect(next.lease, effect);
  db.exec('UPDATE runs SET attempt = max_attempts, lease_expires_at = 1');
  await runs.recover({ stallMs: 60_000 });
  expect(await runs.get(crashed)).toMatchObject({
    status: 'needs_review',
    errorCode: 'UNKNOWN_OUTCOME',
  });
});

test('recovery resends a dispatch the queue lost', async () => {
  await runs.accept(request);
  await runs.markSent((await runs.pendingOutbox(9)).map((m) => m.id));
  expect(await runs.recover({ stallMs: 60_000 })).toEqual({ requeued: 0, expired: 0 });
  expect(await runs.recover({ stallMs: -1 })).toEqual({ requeued: 1, expired: 0 });
  expect(await runs.pendingOutbox(9)).toHaveLength(1);
});

test('cancel stops an idle run now and a running one before its next effect', async () => {
  const idle = await runs.accept({ ...request, idempotencyKey: 'key-0009' });
  if (idle.kind !== 'created') throw new Error(idle.kind);
  expect(await runs.requestCancel(idle.run)).toBe('canceled');
  const lease = await start();
  expect(await runs.requestCancel(lease)).toBe('requested');
  expect((await runs.claimEffect(lease, effect)).kind).toBe('canceled');
});
