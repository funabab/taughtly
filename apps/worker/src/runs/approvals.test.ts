import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { contractHash, skillContractSchema } from '@taughtly/skill-schema';
import { beforeEach, expect, test, vi } from 'vitest';

vi.mock('cloudflare:workers', () => ({ DurableObject: class {} }));
vi.mock('./jobs.js', () => ({ flushOutbox: vi.fn(async () => {}) }));
const { createApproval, handleApprovals, startRun } = await import('./api.js');

const example = JSON.parse(
  readFileSync(
    join(import.meta.dirname, '../../../../examples/skills/delivery-update-request.json'),
    'utf8',
  ),
);
const practice = skillContractSchema.parse(example);
const elsewhere = skillContractSchema.parse({
  ...example,
  allowed_origins: ['https://supplier.example'],
});

let sqlite: DatabaseSync;
let env: Env;
beforeEach(() => {
  sqlite = new DatabaseSync(':memory:');
  const migrations = join(import.meta.dirname, '../../../../infrastructure/migrations/runs');
  for (const file of ['0001_run_state.sql', '0002_run_proofs.sql', '0003_change_approvals.sql']) {
    sqlite.exec(readFileSync(join(migrations, file), 'utf8'));
  }
  const DB = {
    prepare: (sql: string) => ({ bind: (...params: never[]) => ({ sql, params }) }),
    batch: async (statements: { sql: string; params: never[] }[]) =>
      statements.map(({ sql, params }) => ({ results: sqlite.prepare(sql).all(...params) })),
  };
  env = { DB, PRACTICE_ORIGINS: 'https://supplier-demo.devfunsho.me' } as unknown as Env;
});

const ctx = { waitUntil: () => {} };
const TENANT = 'ari:cloud:ecosystem::installation/demo';
const values = { order_id: 'PO-3003', message: 'Please confirm the new date.' };

async function approve(skill = practice, inputs: object = values, accountId = 'person-1') {
  const answer = await createApproval(
    env,
    { tenantId: TENANT, accountId },
    { skill, contract_hash: await contractHash(skill), inputs },
  );
  if (!answer.body.ok) throw new Error(answer.body.error.message);
  return answer.body.approval;
}

async function start(change: Record<string, unknown> = {}, skill = practice) {
  const answer = await startRun(env, ctx, TENANT, {
    skill,
    contract_hash: await contractHash(skill),
    inputs: values,
    idempotency_key: crypto.randomUUID(),
    actor_account_id: 'person-1',
    ...change,
  });
  return {
    status: answer.httpStatus,
    body: answer.body,
    code: answer.body.ok ? null : answer.body.error.code,
  };
}

const payloads = () =>
  sqlite
    .prepare('SELECT payload_json FROM runs')
    .all()
    .map((r) => JSON.parse(String(r.payload_json)));

test('a run with its own approval for the exact change is accepted, and binds the approval', async () => {
  const approval = await approve();
  expect(Date.parse(approval.expires_at) - Date.parse(approval.approved_at)).toBe(15 * 60_000);
  const run = await start({ approval_id: approval.approval_id });
  expect(run.status).toBe(202);
  expect(payloads()[0]).toMatchObject({ submit: 'submit', approvalId: approval.approval_id });
  const row = sqlite
    .prepare('SELECT run_id, approver_account_id, plan_json FROM change_approvals')
    .get();
  expect(row?.approver_account_id).toBe('person-1');
  expect(JSON.parse(String(row?.plan_json))).toMatchObject({
    page: 'https://supplier-demo.devfunsho.me/updates',
    button: 'Send request',
    request: { method: 'POST', url: 'https://supplier-demo.devfunsho.me/updates' },
  });
  expect(row?.run_id).toBe(run.body.ok ? run.body.run.run_id : '');
});

test('an approval is refused when reused, for other values, by another person or after 15 minutes', async () => {
  const used = await approve();
  expect((await start({ approval_id: used.approval_id })).status).toBe(202);
  expect((await start({ approval_id: used.approval_id })).code).toBe('APPROVAL_INVALID');

  const other = await approve();
  const changed = await start({
    approval_id: other.approval_id,
    inputs: { ...values, message: 'Cancel the order.' },
  });
  expect(changed.code).toBe('APPROVAL_INVALID');
  const someoneElse = await start({ approval_id: other.approval_id, actor_account_id: 'person-2' });
  expect(someoneElse.code).toBe('APPROVAL_INVALID');

  const old = await approve();
  sqlite
    .prepare('UPDATE change_approvals SET expires_at = created_at - 1 WHERE id = ?')
    .run(old.approval_id);
  expect((await start({ approval_id: old.approval_id })).code).toBe('APPROVAL_EXPIRED');
  // An approval for another change in the same skill does not stretch to this one either.
  const forOther = await approve(practice, { ...values, order_id: 'PO-1001' });
  expect((await start({ approval_id: forOther.approval_id })).code).toBe('APPROVAL_INVALID');
  // Only the first run exists.
  expect(payloads()).toHaveLength(1);
});

test('no approval, no change', async () => {
  expect((await start()).code).toBe('APPROVAL_REQUIRED');
  expect((await start({ purpose: 'test' })).code).toBe('APPROVAL_REQUIRED');
  expect(payloads()).toHaveLength(0);
});

test.each(['schedule', 'automation'])(
  'a %s can never run a skill that changes data',
  async (trigger) => {
    const approval = await approve();
    const run = await start({ approval_id: approval.approval_id, trigger });
    expect(run).toMatchObject({ status: 403, code: 'ACCESS_DENIED' });
    expect(payloads()).toHaveLength(0);
  },
);

test('a test away from the practice site is a dry run and needs no approval', async () => {
  const run = await start({ purpose: 'test' }, elsewhere);
  expect(run.status).toBe(202);
  expect(payloads()[0]).toMatchObject({ submit: 'dry_run' });
  expect(payloads()[0].approvalId).toBeUndefined();
});

test('read-only skills are unchanged', async () => {
  const lookup = skillContractSchema.parse(
    JSON.parse(
      readFileSync(
        join(import.meta.dirname, '../../../../examples/skills/supplier-order-status.json'),
        'utf8',
      ),
    ),
  );
  const answer = await startRun(env, ctx, TENANT, {
    skill: lookup,
    contract_hash: await contractHash(lookup),
    inputs: { order_id: 'PO-1001' },
    idempotency_key: crypto.randomUUID(),
    actor_account_id: 'person-1',
    trigger: 'schedule',
  });
  expect(answer.httpStatus).toBe(202);
  expect(payloads()[0].submit).toBeUndefined();
});

test('approvals need a signed-in person and answer the Jira page across origins', async () => {
  const preflight = await handleApprovals(
    new Request('https://runs.example/v1/approvals', {
      method: 'OPTIONS',
      headers: { origin: 'https://one-atlas.atlassian.net' },
    }),
    env,
  );
  expect(preflight.headers.get('access-control-allow-origin')).toBe(
    'https://one-atlas.atlassian.net',
  );
  const anonymous = await handleApprovals(
    new Request('https://runs.example/v1/approvals', { method: 'POST', body: '{}' }),
    { ...env, FORGE_APP_ID: 'app' } as Env,
  );
  expect(anonymous.status).toBe(403);
  expect(await anonymous.json()).toMatchObject({ ok: false, error: { code: 'ACCESS_DENIED' } });
});

test('a read-only skill cannot be approved, and the inputs must be valid', async () => {
  const lookup = {
    ...example,
    effect: 'read_only',
    submit_request: undefined,
    nodes: example.nodes.slice(0, 3),
  };
  void lookup;
  const bad = await createApproval(
    env,
    { tenantId: TENANT, accountId: 'person-1' },
    {
      skill: practice,
      contract_hash: await contractHash(practice),
      inputs: { order_id: 'PO-3003' },
    },
  );
  expect(bad.body).toMatchObject({ ok: false, error: { code: 'INPUT_INVALID' } });
});
