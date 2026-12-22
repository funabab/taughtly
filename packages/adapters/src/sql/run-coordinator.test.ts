import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { RunRef } from '@taughtly/contracts';
import { processRun, purgeRuns, type RunExecutor } from '@taughtly/execution-engine';
import { beforeEach, expect, test } from 'vitest';
import { BrowserBudget } from './browser-budget.js';
import { NodeSqlDatabase } from './node.js';
import { MAX_PROOF_BYTES, SqlProofStore } from './proof-store.js';
import { SqlRunCoordinator } from './run-coordinator.js';

const migrations = join(import.meta.dirname, '../../../../infrastructure/migrations/runs');
const schema = ['0001_run_state.sql', '0002_run_proofs.sql', '0003_change_approvals.sql']
  .map((file) => readFileSync(join(migrations, file), 'utf8'))
  .join('\n');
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

const DAY = 24 * 60 * 60_000;
const finishAt = (runId: string, ageMs: number) =>
  db.exec(`UPDATE runs SET updated_at = CAST(unixepoch('subsec') * 1000 AS INTEGER) - ${ageMs}
    WHERE id = '${runId}'`);
const rowsLeft = async (runId: string) => {
  const tables = [
    'run_events',
    'run_outbox',
    'run_effects',
    'resource_locks',
    'browser_usage',
    'run_proofs',
  ];
  const counts = await db.batch(
    [...tables, 'runs'].map((table) => ({
      sql: `SELECT COUNT(*) AS n FROM ${table} WHERE ${table === 'runs' ? 'id' : 'run_id'} = ?1`,
      params: [runId],
    })),
  );
  return counts.map((rows) => Number(rows[0]?.n));
};
async function finished(key: string, ageMs: number) {
  const lease = await start(key);
  await runs.claimEffect(lease, { ...effect, resourceKey: key });
  await runs.settleEffect(lease, 'e1', { status: 'confirmed' });
  await new BrowserBudget(db, DAY).reserve(`usage-${key}`, lease, 1000);
  await new SqlProofStore(db).save(lease, { contentType: 'image/jpeg', image: new Uint8Array(9) });
  await runs.finish(lease, { status: 'succeeded', output: { x: 1 } });
  finishAt(lease.runId, ageMs);
  return lease;
}

test('deletes everything about a run once it finished 30 days ago, and not a minute before', async () => {
  const old = await finished('key-old', 30 * DAY);
  const recent = await finished('key-recent', 30 * DAY - 60_000);
  const before = await rowsLeft(recent.runId);
  expect(before.every((count) => count > 0)).toBe(true);
  const forgotten: string[] = [];
  const purge = () => purgeRuns(runs, async (ref) => void forgotten.push(ref.runId));

  expect(await purge()).toBe(1);
  expect(await rowsLeft(old.runId)).toEqual([0, 0, 0, 0, 0, 0, 0]);
  expect(await rowsLeft(recent.runId)).toEqual(before);
  expect(forgotten).toEqual([old.runId]);
  expect(await purge()).toBe(0);
});

test('never deletes an unfinished run or one with an unresolved write', async () => {
  const unresolved = await start('key-unresolved');
  await runs.claimEffect(unresolved, effect);
  await runs.finish(unresolved, { status: 'needs_review' });
  const running = await start('key-running');
  await runs.accept({ ...request, idempotencyKey: 'key-queued' });
  db.exec('UPDATE runs SET updated_at = 1');
  expect(await runs.finishedBefore(30 * DAY, 100)).toEqual([]);
  expect(await runs.deleteFinished([unresolved, running])).toBe(0);
  db.exec("UPDATE runs SET status = 'waiting_approval'");
  expect(await runs.finishedBefore(30 * DAY, 100)).toEqual([]);
});

test('deleting one tenant’s run leaves another tenant’s run with the same ID', async () => {
  const { runId } = await finished('key-shared', 31 * DAY);
  for (const table of ['runs', 'run_events']) {
    const columns = (await db.batch([{ sql: `PRAGMA table_info(${table})`, params: [] }]))[0]
      ?.map((column) => column.name)
      .filter((name) => name !== 'tenant_id');
    db.exec(`INSERT INTO ${table} (tenant_id, ${columns}) SELECT 't2', ${columns} FROM ${table}`);
  }
  const events = async () =>
    (await db.batch([{ sql: 'SELECT DISTINCT tenant_id FROM run_events', params: [] }]))[0];
  expect(await runs.deleteFinished([{ tenantId: 't1', runId }])).toBe(1);
  expect(await runs.get({ tenantId: 't1', runId })).toBeNull();
  expect(await runs.get({ tenantId: 't2', runId })).not.toBeNull();
  expect(await events()).toEqual([{ tenant_id: 't2' }]);
});

test('a failed cleanup keeps that run, deletes the others and works on the next try', async () => {
  const stuck = await finished('key-stuck', 32 * DAY);
  const other = await finished('key-other', 31 * DAY);
  let broken = true;
  const forget = async (ref: { runId: string }) => {
    if (broken && ref.runId === stuck.runId) throw new Error('storage unavailable');
  };
  await expect(purgeRuns(runs, forget)).rejects.toThrow('not deleted');
  expect(await runs.get(stuck)).not.toBeNull();
  expect(await runs.get(other)).toBeNull();

  broken = false;
  const failing = {
    finishedBefore: runs.finishedBefore.bind(runs),
    deleteFinished: () => Promise.reject(new Error('D1 down')),
  };
  await expect(purgeRuns(failing, forget)).rejects.toThrow('D1 down');
  expect(await purgeRuns(runs, forget)).toBe(1);
  expect(await runs.get(stuck)).toBeNull();
});

/**
 * A model of the free plan with a virtual clock: one browser start every 20 seconds, 5 seconds of
 * browser time per run, and two active runs per tenant. The state and the retry rule are real.
 */
async function simulate(startIntervalMs: number, count: number) {
  let now = 0;
  let nextStart = 0;
  let deliveries = 0;
  let lastFinish = 0;
  const order: string[] = [];
  const events: { at: number; run: () => void }[] = [];
  const at = (delay: number, run: () => void) => events.push({ at: now + delay, run });
  const refs: RunRef[] = [];
  for (let index = 0; index < count; index++) {
    const accepted = await runs.accept({
      ...request,
      tenantId: `sim-${index % 4}`,
      idempotencyKey: `key-sim-${index}`,
    });
    if (accepted.kind !== 'created') throw new Error(accepted.kind);
    refs.push(accepted.run);
    db.exec(`UPDATE runs SET created_at = ${index} WHERE id = '${accepted.run.runId}'`);
  }
  const deliver = async (ref: RunRef) => {
    deliveries++;
    const execute: RunExecutor = async () => {
      if (now < nextStart) {
        return { kind: 'retry', afterMs: nextStart - now, refundAttempt: true };
      }
      nextStart = now + 20_000;
      order.push(ref.runId);
      await new Promise<void>((resolve) => at(5_000, resolve));
      return { kind: 'finished', status: 'succeeded' };
    };
    const options = { owner: 'w', leaseMs: 90_000, timeoutMs: 60_000, startIntervalMs };
    const result = await processRun(runs, ref, execute, options);
    if (result.kind === 'done') lastFinish = now;
    else at(Math.ceil(result.afterMs / 1000) * 1000, () => void deliver(ref));
  };
  for (const ref of refs) at(0, () => void deliver(ref));
  while (events.length) {
    events.sort((a, b) => a.at - b.at);
    const next = events.shift();
    if (!next) break;
    now = next.at;
    next.run();
    await new Promise((resolve) => setImmediate(resolve));
  }
  return { deliveries, lastFinish, inOrder: order.join() === refs.map((r) => r.runId).join() };
}

test('waiting runs start in order and ask for a browser only a few times', async () => {
  const result = await simulate(20_000, 14);
  expect(result.inOrder).toBe(true);
  // The fastest the plan allows: 13 waits of 20 seconds, then one run.
  expect(result.lastFinish).toBe(265_000);
  // It took 105 when every waiting run asked again at the same moment.
  expect(result.deliveries).toBeLessThanOrEqual(50);
});

test('keeps one proof per run, replaces it on a later attempt and refuses one that is too large', async () => {
  const proofs = new SqlProofStore(db);
  const ref = { tenantId: 't1', runId: 'r1' };
  expect(await proofs.get(ref)).toBeNull();
  expect(await proofs.has(ref)).toBe(false);
  await proofs.save(ref, { contentType: 'image/jpeg', image: new Uint8Array([1, 2, 3]) });
  await proofs.save(ref, { contentType: 'image/jpeg', image: new Uint8Array([4, 5]) });
  expect(await proofs.get(ref)).toEqual({
    contentType: 'image/jpeg',
    image: new Uint8Array([4, 5]),
  });
  expect(await proofs.has(ref)).toBe(true);
  expect(await proofs.get({ tenantId: 't2', runId: 'r1' })).toBeNull();
  const large = { contentType: 'image/jpeg', image: new Uint8Array(MAX_PROOF_BYTES + 1) };
  expect(await proofs.save(ref, large)).toBe(false);
  expect(await proofs.save(ref, { contentType: 'image/jpeg', image: new Uint8Array() })).toBe(
    false,
  );
});
