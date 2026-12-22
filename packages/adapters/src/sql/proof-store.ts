import type { RunRef } from '@taughtly/contracts';
import { NOW, type SqlDatabase } from './database.js';

export interface Proof {
  contentType: string;
  image: Uint8Array;
}

/** Larger pictures are dropped. D1 allows 2 MB per row. */
export const MAX_PROOF_BYTES = 1_500_000;

/**
 * One picture per run of the page its result was read from (ADR 0011). The run coordinator deletes
 * it together with the run.
 */
/** `after`: the page the result was read from. `before`: the page just before a change was sent. */
export type ProofKind = 'after' | 'before';

export class SqlProofStore {
  readonly #db: SqlDatabase;
  readonly #table: string;

  constructor(db: SqlDatabase, kind: ProofKind = 'after') {
    this.#db = db;
    this.#table = kind === 'before' ? 'run_proofs_before' : 'run_proofs';
  }

  /** A later attempt of the same run replaces the picture. Returns false when it is too large. */
  async save(ref: RunRef, proof: Proof): Promise<boolean> {
    if (proof.image.byteLength === 0 || proof.image.byteLength > MAX_PROOF_BYTES) return false;
    await this.#db.batch([
      {
        sql: `INSERT INTO ${this.#table} (tenant_id, run_id, content_type, image, created_at)
          VALUES (?1, ?2, ?3, ?4, ${NOW})
          ON CONFLICT (tenant_id, run_id) DO UPDATE SET
            content_type = excluded.content_type, image = excluded.image, created_at = excluded.created_at`,
        params: [ref.tenantId, ref.runId, proof.contentType, proof.image],
      },
    ]);
    return true;
  }

  async has(ref: RunRef): Promise<boolean> {
    const [rows] = await this.#db.batch([
      {
        sql: `SELECT 1 AS found FROM ${this.#table} WHERE tenant_id = ?1 AND run_id = ?2`,
        params: [ref.tenantId, ref.runId],
      },
    ]);
    return (rows?.length ?? 0) > 0;
  }

  async get(ref: RunRef): Promise<Proof | null> {
    const [rows] = await this.#db.batch([
      {
        sql: `SELECT content_type, image FROM ${this.#table} WHERE tenant_id = ?1 AND run_id = ?2`,
        params: [ref.tenantId, ref.runId],
      },
    ]);
    const row = rows?.[0];
    if (!row) return null;
    // Node's SQLite returns a Uint8Array, D1 an array of numbers.
    return {
      contentType: String(row.content_type),
      image: new Uint8Array(row.image as ArrayLike<number>),
    };
  }
}
