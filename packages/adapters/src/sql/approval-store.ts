import { NOW, type SqlDatabase } from './database.js';

export interface NewApproval {
  tenantId: string;
  approvalId: string;
  approvalHash: string;
  approverAccountId: string;
  skillId: string;
  versionId: string;
  contractHash: string;
  /** The exact change the person saw, as JSON. */
  planJson: string;
  ttlMs: number;
}

export interface StoredApproval {
  approvalId: string;
  approvalHash: string;
  approverAccountId: string;
  createdAt: number;
  expiresAt: number;
  runId: string | null;
  expired: boolean;
}

/** Unused approvals are kept this long after they expire, then deleted. */
const UNUSED_KEPT_MS = 24 * 60 * 60_000;

/**
 * Approvals of one exact change each (ADR 0015). Every time is the database clock. An approval is
 * used once: `use` binds it to one run, atomically.
 */
export class SqlApprovalStore {
  readonly #db: SqlDatabase;

  constructor(db: SqlDatabase) {
    this.#db = db;
  }

  async create(approval: NewApproval): Promise<StoredApproval> {
    const [rows] = await this.#db.batch([
      {
        sql: `INSERT INTO change_approvals (tenant_id, id, approval_hash, approver_account_id,
            skill_id, version_id, contract_hash, plan_json, created_at, expires_at)
          VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ${NOW}, ${NOW} + ?9)
          RETURNING created_at, expires_at`,
        params: [
          approval.tenantId,
          approval.approvalId,
          approval.approvalHash,
          approval.approverAccountId,
          approval.skillId,
          approval.versionId,
          approval.contractHash,
          approval.planJson,
          approval.ttlMs,
        ],
      },
    ]);
    const row = rows?.[0] ?? {};
    return {
      approvalId: approval.approvalId,
      approvalHash: approval.approvalHash,
      approverAccountId: approval.approverAccountId,
      createdAt: Number(row.created_at),
      expiresAt: Number(row.expires_at),
      runId: null,
      expired: false,
    };
  }

  async get(tenantId: string, approvalId: string): Promise<StoredApproval | null> {
    const [rows] = await this.#db.batch([
      {
        sql: `SELECT id, approval_hash, approver_account_id, created_at, expires_at, run_id,
            expires_at <= ${NOW} AS expired
          FROM change_approvals WHERE tenant_id = ?1 AND id = ?2`,
        params: [tenantId, approvalId],
      },
    ]);
    const row = rows?.[0];
    if (!row) return null;
    return {
      approvalId: String(row.id),
      approvalHash: String(row.approval_hash),
      approverAccountId: String(row.approver_account_id),
      createdAt: Number(row.created_at),
      expiresAt: Number(row.expires_at),
      runId: row.run_id === null ? null : String(row.run_id),
      expired: Number(row.expired) === 1,
    };
  }

  /** Binds an unused, unexpired approval with this hash to one run. False when that is not possible. */
  async use(tenantId: string, approvalId: string, hash: string, runId: string): Promise<boolean> {
    const [rows] = await this.#db.batch([
      {
        sql: `UPDATE change_approvals SET run_id = ?4, used_at = ${NOW}
          WHERE tenant_id = ?1 AND id = ?2 AND approval_hash = ?3 AND run_id IS NULL
            AND expires_at > ${NOW}
          RETURNING id`,
        params: [tenantId, approvalId, hash, runId],
      },
    ]);
    return (rows?.length ?? 0) === 1;
  }

  /** Deletes approvals nobody used, a day after they expired. Used ones go with their run. */
  async purgeUnused(): Promise<number> {
    const [rows] = await this.#db.batch([
      {
        sql: `DELETE FROM change_approvals WHERE run_id IS NULL AND expires_at <= ${NOW} - ?1
          RETURNING id`,
        params: [UNUSED_KEPT_MS],
      },
    ]);
    return rows?.length ?? 0;
  }
}
