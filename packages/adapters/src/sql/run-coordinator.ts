import type {
  AcceptResult,
  AcceptRunRequest,
  AcquireResult,
  ClaimResult,
  EffectStatus,
  Lease,
  OutboxMessage,
  RunCoordinatorPort,
  RunRecord,
  RunRef,
  RunStatus,
  TerminalStatus,
  WaitRequest,
} from '@taughtly/contracts';
import {
  NOW,
  type SqlDatabase,
  type SqlRow,
  type SqlStatement,
  type SqlValue,
} from './database.js';

export interface CoordinatorOptions {
  /** Runs one tenant may execute at the same time. */
  maxActivePerTenant: number;
  /** Unfinished runs one tenant may have. */
  maxOpenPerTenant: number;
  maxAttempts: number;
}

export const DEFAULT_OPTIONS: CoordinatorOptions = {
  maxActivePerTenant: 2,
  maxOpenPerTenant: 20,
  maxAttempts: 5,
};

const TERMINAL =
  "('succeeded', 'partially_succeeded', 'needs_review', 'failed', 'timed_out', 'canceled')";
const WAITING = "('waiting_input', 'waiting_auth', 'waiting_approval', 'waiting_human')";
const NEW_ID = 'lower(hex(randomblob(16)))';
/** ?1 tenant, ?2 run, ?3 fence. The fence only moves on acquire, so equality proves ownership. */
const OWNED = "tenant_id = ?1 AND id = ?2 AND fence = ?3 AND status = 'running'";
const HAS_UNRESOLVED = `EXISTS (SELECT 1 FROM run_effects e WHERE e.tenant_id = runs.tenant_id
  AND e.run_id = runs.id AND e.status IN ('claimed', 'unknown'))`;
/** A run with an unresolved write is not finished: its record keeps the resource closed. */
const DELETABLE = `status IN ${TERMINAL} AND NOT ${HAS_UNRESOLVED}`;

/**
 * Run state on any SQLite-compatible database. Every method is one transaction whose statements are
 * guarded by the same condition, so a stale worker changes nothing. Dependent rows are written before
 * the run row, because updating the run would make the shared condition false.
 */
export class SqlRunCoordinator implements RunCoordinatorPort {
  readonly #db: SqlDatabase;
  readonly #options: CoordinatorOptions;

  constructor(db: SqlDatabase, options: Partial<CoordinatorOptions> = {}) {
    this.#db = db;
    this.#options = { ...DEFAULT_OPTIONS, ...options };
  }

  async accept(request: AcceptRunRequest): Promise<AcceptResult> {
    const runId = crypto.randomUUID();
    const { tenantId, principalId, skillId, operation, idempotencyKey } = request;
    const created = 'FROM runs WHERE tenant_id = ?1 AND id = ?2';
    const [, , , found] = await this.#db.batch([
      {
        sql: `INSERT INTO runs (tenant_id, id, principal_id, skill_id, skill_version, operation,
            idempotency_key, request_hash, contract_hash, payload_json, status, max_attempts,
            deadline_at, created_at, updated_at)
          SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, 'queued', ?11, ${NOW} + ?12, ${NOW}, ${NOW}
          WHERE (SELECT COUNT(*) FROM runs WHERE tenant_id = ?1 AND status NOT IN ${TERMINAL}) < ?13
          ON CONFLICT (tenant_id, principal_id, skill_id, operation, idempotency_key) DO NOTHING`,
        params: [
          tenantId,
          runId,
          principalId,
          skillId,
          request.skillVersion,
          operation,
          idempotencyKey,
          request.requestHash,
          request.contractHash,
          JSON.stringify(request.payload),
          this.#options.maxAttempts,
          request.deadlineMs,
          this.#options.maxOpenPerTenant,
        ],
      },
      {
        sql: `INSERT INTO run_outbox (id, tenant_id, run_id, topic, created_at)
          SELECT ${NEW_ID}, tenant_id, id, 'run.dispatch', ${NOW} ${created}`,
        params: [tenantId, runId],
      },
      event('accepted', 'tenant_id = ?1 AND id = ?2', [tenantId, runId]),
      {
        sql: `SELECT * FROM runs WHERE tenant_id = ?1 AND principal_id = ?2 AND skill_id = ?3
          AND operation = ?4 AND idempotency_key = ?5`,
        params: [tenantId, principalId, skillId, operation, idempotencyKey],
      },
    ]);
    const row = found?.[0];
    if (!row) return { kind: 'quota' };
    const run = toRun(row);
    if (run.runId === runId) return { kind: 'created', run };
    if (run.requestHash !== request.requestHash) return { kind: 'conflict', runId: run.runId };
    return { kind: 'existing', run };
  }

  async get(ref: RunRef): Promise<RunRecord | null> {
    const [rows] = await this.#db.batch([selectRun(ref)]);
    return rows?.[0] ? toRun(rows[0]) : null;
  }

  async acquire(ref: RunRef, owner: string, ttlMs: number): Promise<AcquireResult> {
    const runnable = `tenant_id = ?1 AND id = ?2 AND cancel_requested = 0 AND deadline_at > ${NOW}
      AND attempt < max_attempts
      AND (status = 'queued' OR (status = 'running' AND lease_expires_at <= ${NOW}))
      AND (SELECT COUNT(*) FROM runs o WHERE o.tenant_id = ?1 AND o.id <> ?2
        AND o.status = 'running' AND o.lease_expires_at > ${NOW}) < ?3`;
    const active = this.#options.maxActivePerTenant;
    const [, updated, current] = await this.#db.batch([
      event('lease_acquired', runnable, [ref.tenantId, ref.runId, active], 'fence + 1'),
      {
        sql: `UPDATE runs SET status = 'running', fence = fence + 1, attempt = attempt + 1,
            lease_owner = ?4, lease_expires_at = ${NOW} + ?5, updated_at = ${NOW}
          WHERE ${runnable} RETURNING *`,
        params: [ref.tenantId, ref.runId, active, owner, ttlMs],
      },
      selectRun(ref),
    ]);
    if (updated?.[0]) {
      const run = toRun(updated[0]);
      return { kind: 'acquired', run, lease: { ...ref, owner, fence: run.fence } };
    }
    const row = current?.[0];
    if (!row) return { kind: 'not_runnable' };
    if (row.status !== 'queued' && row.status !== 'running') return { kind: 'not_runnable' };
    if (row.cancel_requested === 1) return { kind: 'not_runnable' };
    if (row.status === 'queued' && Number(row.attempt) >= Number(row.max_attempts)) {
      return { kind: 'exhausted' };
    }
    return { kind: 'busy' };
  }

  async renew(lease: Lease, ttlMs: number): Promise<boolean> {
    return this.#owned(lease, `lease_expires_at = ${NOW} + ?4`, [ttlMs]);
  }

  async claimEffect(
    lease: Lease,
    effect: { effectKey: string; effectHash: string; resourceKey: string; settleMs: number },
  ): Promise<ClaimResult> {
    const claimId = crypto.randomUUID();
    const { tenantId, runId, fence } = lease;
    // The lease must outlive the write, or a successor could start while it is still in flight.
    const live = `EXISTS (SELECT 1 FROM runs WHERE ${OWNED} AND cancel_requested = 0
      AND deadline_at > ${NOW} AND lease_expires_at > ${NOW} + ?5)`;
    const [, , effects, locks, runs] = await this.#db.batch([
      {
        // Another run's unresolved write keeps the resource closed, even after its lock expired.
        sql: `INSERT INTO resource_locks (tenant_id, resource_key, run_id, fence, expires_at)
          SELECT ?1, ?4, ?2, 1, ${NOW} + ?5 WHERE ${live}
            AND NOT EXISTS (SELECT 1 FROM run_effects WHERE tenant_id = ?1 AND resource_key = ?4
              AND run_id <> ?2 AND status IN ('claimed', 'unknown'))
          ON CONFLICT (tenant_id, resource_key) DO UPDATE
            SET run_id = excluded.run_id, fence = fence + 1, expires_at = excluded.expires_at
            WHERE resource_locks.run_id = excluded.run_id OR resource_locks.expires_at <= ${NOW}`,
        params: [tenantId, runId, fence, effect.resourceKey, effect.settleMs],
      },
      {
        sql: `INSERT INTO run_effects (tenant_id, run_id, effect_key, effect_hash, resource_key,
            status, claim_id, fence, settle_after, created_at, updated_at)
          SELECT ?1, ?2, ?6, ?7, ?4, 'claimed', ?8, ?3, ${NOW} + ?5, ${NOW}, ${NOW} WHERE ${live}
            AND EXISTS (SELECT 1 FROM resource_locks WHERE tenant_id = ?1 AND resource_key = ?4
              AND run_id = ?2 AND expires_at > ${NOW})
          ON CONFLICT (tenant_id, run_id, effect_key) DO UPDATE
            SET status = 'claimed', claim_id = excluded.claim_id, fence = excluded.fence,
              settle_after = excluded.settle_after, updated_at = excluded.updated_at
            WHERE run_effects.status = 'absent' AND run_effects.effect_hash = excluded.effect_hash`,
        params: [
          tenantId,
          runId,
          fence,
          effect.resourceKey,
          effect.settleMs,
          effect.effectKey,
          effect.effectHash,
          claimId,
        ],
      },
      {
        sql: `SELECT *, settle_after <= ${NOW} AS settled FROM run_effects
          WHERE tenant_id = ?1 AND run_id = ?2 AND effect_key = ?3`,
        params: [tenantId, runId, effect.effectKey],
      },
      {
        sql: 'SELECT * FROM resource_locks WHERE tenant_id = ?1 AND resource_key = ?2',
        params: [tenantId, effect.resourceKey],
      },
      {
        sql: `SELECT cancel_requested, deadline_at <= ${NOW} AS late,
            fence = ?3 AND status = 'running' AND lease_expires_at > ${NOW} + ?4 AS live
          FROM runs WHERE tenant_id = ?1 AND id = ?2`,
        params: [tenantId, runId, fence, effect.settleMs],
      },
    ]);
    const row = effects?.[0];
    if (row?.claim_id === claimId) {
      return { kind: 'claimed', resourceFence: Number(locks?.[0]?.fence) };
    }
    const run = runs?.[0];
    if (!run?.live) return { kind: 'lease_lost' };
    if (row && row.status !== 'absent') {
      return {
        kind: 'existing',
        effect: {
          effectKey: effect.effectKey,
          status: row.status as EffectStatus,
          externalId: (row.external_id as string | null) ?? null,
          settled: row.settled === 1,
        },
      };
    }
    if (run.cancel_requested === 1 || run.late === 1) return { kind: 'canceled' };
    return { kind: 'resource_locked' };
  }

  async settleEffect(
    lease: Lease,
    effectKey: string,
    outcome: { status: 'confirmed' | 'absent' | 'unknown'; externalId?: string },
  ): Promise<boolean> {
    const { tenantId, runId, fence } = lease;
    const owned = `EXISTS (SELECT 1 FROM runs WHERE ${OWNED})`;
    const [updated] = await this.#db.batch([
      {
        // A confirmed effect is final.
        sql: `UPDATE run_effects SET status = ?5, external_id = ?6, updated_at = ${NOW}
          WHERE tenant_id = ?1 AND run_id = ?2 AND effect_key = ?4
            AND status IN ('claimed', 'unknown') AND ${owned} RETURNING effect_key`,
        params: [tenantId, runId, fence, effectKey, outcome.status, outcome.externalId ?? null],
      },
      {
        sql: `UPDATE resource_locks SET expires_at = 0 WHERE tenant_id = ?1 AND run_id = ?2
          AND ${owned} AND resource_key = (SELECT resource_key FROM run_effects
            WHERE tenant_id = ?1 AND run_id = ?2 AND effect_key = ?4
              AND status IN ('confirmed', 'absent'))`,
        params: [tenantId, runId, fence, effectKey],
      },
      event(`effect_${outcome.status}`, OWNED, [tenantId, runId, fence]),
    ]);
    return updated?.length === 1;
  }

  async checkpoint(lease: Lease, nextStep: number): Promise<boolean> {
    return this.#owned(lease, 'checkpoint = MAX(checkpoint, ?4)', [nextStep]);
  }

  async takeDecision(lease: Lease, subject: string): Promise<'granted' | 'denied' | 'none'> {
    const { tenantId, runId, fence } = lease;
    const [before] = await this.#db.batch([
      {
        sql: `SELECT decision FROM runs WHERE ${OWNED} AND wait_subject = ?4`,
        params: [tenantId, runId, fence, subject],
      },
      {
        sql: `UPDATE runs SET decision = NULL, wait_subject = NULL WHERE ${OWNED}
          AND wait_subject = ?4 AND decision IS NOT NULL`,
        params: [tenantId, runId, fence, subject],
      },
    ]);
    const decision = before?.[0]?.decision;
    return decision === 'granted' || decision === 'denied' ? decision : 'none';
  }

  async wait(lease: Lease, request: WaitRequest): Promise<boolean> {
    return this.#owned(
      lease,
      `status = ?4, wait_token_hash = ?5, wait_subject = ?6, wait_expires_at = ${NOW} + ?7,
        decision = NULL, lease_owner = NULL, lease_expires_at = NULL, attempt = attempt - 1`,
      [request.status, request.tokenHash, request.subject, request.ttlMs],
      request.status,
    );
  }

  async resume(
    ref: RunRef,
    decision: { tokenHash: string; subject: string; granted: boolean },
  ): Promise<boolean> {
    const open = `tenant_id = ?1 AND id = ?2 AND status IN ${WAITING} AND wait_token_hash = ?3
      AND wait_subject = ?4 AND wait_expires_at > ${NOW} AND cancel_requested = 0`;
    const params = [ref.tenantId, ref.runId, decision.tokenHash, decision.subject];
    const [, , updated] = await this.#db.batch([
      event(decision.granted ? 'resumed' : 'denied', open, params),
      dispatch(open, params),
      {
        sql: `UPDATE runs SET status = 'queued', decision = ?5, wait_token_hash = NULL,
            wait_expires_at = NULL, updated_at = ${NOW} WHERE ${open} RETURNING id`,
        params: [...params, decision.granted ? 'granted' : 'denied'],
      },
    ]);
    return updated?.length === 1;
  }

  async finish(
    lease: Lease,
    result: { status: TerminalStatus; errorCode?: string; output?: unknown },
  ): Promise<boolean> {
    const { tenantId, runId, fence } = lease;
    // A run can never report success while one of its writes is unresolved.
    const allowed = result.status === 'succeeded' ? `${OWNED} AND NOT ${HAS_UNRESOLVED}` : OWNED;
    const params = [tenantId, runId, fence];
    const [, , updated] = await this.#db.batch([
      event(result.status, allowed, params),
      {
        sql: `INSERT INTO run_outbox (id, tenant_id, run_id, topic, created_at)
          SELECT ${NEW_ID}, tenant_id, id, 'run.finished', ${NOW} FROM runs WHERE ${allowed}`,
        params,
      },
      {
        sql: `UPDATE runs SET status = ?4, error_code = ?5, output_json = ?6, lease_owner = NULL,
            lease_expires_at = NULL, updated_at = ${NOW} WHERE ${allowed} RETURNING id`,
        params: [
          ...params,
          result.status,
          result.errorCode ?? null,
          result.output === undefined ? null : JSON.stringify(result.output),
        ],
      },
    ]);
    return updated?.length === 1;
  }

  async release(lease: Lease, options: { refundAttempt?: boolean } = {}): Promise<boolean> {
    return this.#owned(
      lease,
      `status = 'queued', lease_owner = NULL, lease_expires_at = NULL${
        options.refundAttempt ? ', attempt = attempt - 1' : ''
      }`,
      [],
    );
  }

  async requestCancel(ref: RunRef): Promise<'canceled' | 'requested' | 'ignored'> {
    const params = [ref.tenantId, ref.runId];
    const idle = `tenant_id = ?1 AND id = ?2 AND (status = 'queued' OR status IN ${WAITING})`;
    const [, , , canceled, requested] = await this.#db.batch([
      event('cancel_requested', `tenant_id = ?1 AND id = ?2 AND status NOT IN ${TERMINAL}`, params),
      event('canceled', `${idle} AND NOT ${HAS_UNRESOLVED}`, params),
      {
        sql: `INSERT INTO run_outbox (id, tenant_id, run_id, topic, created_at)
          SELECT ${NEW_ID}, tenant_id, id, 'run.finished', ${NOW} FROM runs WHERE ${idle}`,
        params,
      },
      {
        sql: `UPDATE runs SET status = CASE WHEN ${HAS_UNRESOLVED} THEN 'needs_review'
            ELSE 'canceled' END, cancel_requested = 1, updated_at = ${NOW}
          WHERE ${idle} RETURNING id`,
        params,
      },
      {
        sql: `UPDATE runs SET cancel_requested = 1, updated_at = ${NOW}
          WHERE tenant_id = ?1 AND id = ?2 AND status = 'running' RETURNING id`,
        params,
      },
    ]);
    if (canceled?.length) return 'canceled';
    return requested?.length ? 'requested' : 'ignored';
  }

  async recover(options: { stallMs: number }): Promise<{ requeued: number; expired: number }> {
    const crashed = `status = 'running' AND lease_expires_at <= ${NOW}`;
    const dead = `(status NOT IN ${TERMINAL} AND deadline_at <= ${NOW}
        AND NOT (status = 'running' AND lease_expires_at > ${NOW}))
      OR (status IN ${WAITING} AND wait_expires_at <= ${NOW})
      OR ((status = 'queued' OR (${crashed})) AND (attempt >= max_attempts OR cancel_requested = 1))`;
    const lost = `(${crashed}) OR (status = 'queued' AND updated_at <= ${NOW} - ?1
      AND NOT EXISTS (SELECT 1 FROM run_outbox o WHERE o.tenant_id = runs.tenant_id
        AND o.run_id = runs.id AND o.sent_at IS NULL))`;
    const [, , expired, requeued] = await this.#db.batch([
      event('expired', dead, []),
      {
        sql: `INSERT INTO run_outbox (id, tenant_id, run_id, topic, created_at)
          SELECT ${NEW_ID}, tenant_id, id, 'run.finished', ${NOW} FROM runs WHERE ${dead}`,
        params: [],
      },
      {
        sql: `UPDATE runs SET status = CASE WHEN ${HAS_UNRESOLVED} THEN 'needs_review'
              WHEN cancel_requested = 1 THEN 'canceled'
              WHEN attempt >= max_attempts AND deadline_at > ${NOW} AND status NOT IN ${WAITING}
                THEN 'failed' ELSE 'timed_out' END,
            error_code = CASE WHEN ${HAS_UNRESOLVED} THEN 'UNKNOWN_OUTCOME'
              WHEN cancel_requested = 1 THEN NULL
              WHEN attempt >= max_attempts AND deadline_at > ${NOW} AND status NOT IN ${WAITING}
                THEN 'PROVIDER_UNAVAILABLE' ELSE 'TIMEOUT' END,
            lease_owner = NULL, lease_expires_at = NULL, updated_at = ${NOW}
          WHERE ${dead} RETURNING id`,
        params: [],
      },
      {
        // updated_at = 0 marks the rows picked here until the last statement of this transaction.
        sql: `UPDATE runs SET status = 'queued', lease_owner = NULL, lease_expires_at = NULL,
            updated_at = 0 WHERE ${lost} RETURNING id`,
        params: [options.stallMs],
      },
      event('requeued', 'updated_at = 0', []),
      dispatch('updated_at = 0', []),
      { sql: `UPDATE runs SET updated_at = ${NOW} WHERE updated_at = 0`, params: [] },
    ]);
    return { requeued: requeued?.length ?? 0, expired: expired?.length ?? 0 };
  }

  async runsAhead(ref: RunRef): Promise<number> {
    const [rows] = await this.#db.batch([
      {
        sql: `SELECT COUNT(*) AS ahead FROM runs o, runs r WHERE r.tenant_id = ?1 AND r.id = ?2
          AND o.status IN ('queued', 'running') AND (o.created_at, o.id) < (r.created_at, r.id)`,
        params: [ref.tenantId, ref.runId],
      },
    ]);
    return Number(rows?.[0]?.ahead ?? 0);
  }

  async finishedBefore(ageMs: number, limit: number): Promise<RunRef[]> {
    const [rows] = await this.#db.batch([
      {
        // A finished run never changes again, so updated_at is when it finished.
        sql: `SELECT tenant_id, id FROM runs WHERE ${DELETABLE} AND updated_at <= ${NOW} - ?1
          ORDER BY updated_at LIMIT ?2`,
        params: [ageMs, limit],
      },
    ]);
    return (rows ?? []).map((row) => ({ tenantId: String(row.tenant_id), runId: String(row.id) }));
  }

  async deleteFinished(refs: RunRef[]): Promise<number> {
    if (!refs.length) return 0;
    const params = [JSON.stringify(refs.map((ref) => [ref.tenantId, ref.runId]))];
    const chosen = `SELECT tenant_id, id FROM runs WHERE (tenant_id, id) IN
      (SELECT value ->> 0, value ->> 1 FROM json_each(?1)) AND ${DELETABLE}`;
    // The run row goes last, because the other statements look it up.
    const results = await this.#db.batch([
      ...[
        'run_events',
        'run_outbox',
        'resource_locks',
        'browser_usage',
        'run_effects',
        'run_proofs',
        'run_proofs_before',
        'change_approvals',
      ].map((table) => ({
        sql: `DELETE FROM ${table} WHERE (tenant_id, run_id) IN (${chosen})`,
        params,
      })),
      { sql: `DELETE FROM runs WHERE (tenant_id, id) IN (${chosen}) RETURNING id`, params },
    ]);
    return results.at(-1)?.length ?? 0;
  }

  async pendingOutbox(limit: number): Promise<OutboxMessage[]> {
    const [rows] = await this.#db.batch([
      {
        sql: `SELECT id, tenant_id, run_id, topic FROM run_outbox WHERE sent_at IS NULL
          ORDER BY created_at LIMIT ?1`,
        params: [limit],
      },
    ]);
    return (rows ?? []).map((row) => ({
      id: String(row.id),
      tenantId: String(row.tenant_id),
      runId: String(row.run_id),
      topic: row.topic as OutboxMessage['topic'],
    }));
  }

  async markSent(ids: string[]): Promise<void> {
    if (!ids.length) return;
    await this.#db.batch([
      {
        sql: `UPDATE run_outbox SET sent_at = ${NOW} WHERE sent_at IS NULL
          AND id IN (SELECT value FROM json_each(?1))`,
        params: [JSON.stringify(ids)],
      },
    ]);
  }

  async #owned(
    { tenantId, runId, fence }: Lease,
    assignments: string,
    values: SqlValue[],
    eventType?: string,
  ): Promise<boolean> {
    const results = await this.#db.batch([
      ...(eventType ? [event(eventType, OWNED, [tenantId, runId, fence])] : []),
      {
        sql: `UPDATE runs SET ${assignments}, updated_at = ${NOW} WHERE ${OWNED} RETURNING id`,
        params: [tenantId, runId, fence, ...values],
      },
    ]);
    return results.at(-1)?.length === 1;
  }
}

function event(type: string, where: string, params: SqlValue[], fence = 'fence'): SqlStatement {
  return {
    sql: `INSERT INTO run_events (tenant_id, run_id, seq, type, fence, created_at)
      SELECT tenant_id, id, (SELECT COALESCE(MAX(v.seq), 0) + 1 FROM run_events v
        WHERE v.tenant_id = runs.tenant_id AND v.run_id = runs.id), '${type}', ${fence}, ${NOW}
      FROM runs WHERE ${where}`,
    params,
  };
}

function dispatch(where: string, params: SqlValue[]): SqlStatement {
  return {
    sql: `INSERT INTO run_outbox (id, tenant_id, run_id, topic, created_at)
      SELECT ${NEW_ID}, tenant_id, id, 'run.dispatch', ${NOW} FROM runs WHERE ${where}`,
    params,
  };
}

function selectRun(ref: RunRef): SqlStatement {
  return {
    sql: 'SELECT * FROM runs WHERE tenant_id = ?1 AND id = ?2',
    params: [ref.tenantId, ref.runId],
  };
}

function toRun(row: SqlRow): RunRecord {
  return {
    tenantId: String(row.tenant_id),
    runId: String(row.id),
    status: row.status as RunStatus,
    fence: Number(row.fence),
    attempt: Number(row.attempt),
    checkpoint: Number(row.checkpoint),
    skillId: String(row.skill_id),
    skillVersion: String(row.skill_version),
    contractHash: String(row.contract_hash),
    requestHash: String(row.request_hash),
    payload: JSON.parse(String(row.payload_json)),
    deadlineAt: Number(row.deadline_at),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
    errorCode: (row.error_code as string | null) ?? null,
    output: row.output_json ? JSON.parse(String(row.output_json)) : null,
    cancelRequested: row.cancel_requested === 1,
  };
}
