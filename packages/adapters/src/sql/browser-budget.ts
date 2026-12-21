import type { RunRef } from '@taughtly/contracts';
import { NOW, type SqlDatabase } from './database.js';

const DAY_START = `(${NOW} / 86400000 * 86400000)`;

export interface DailyUsage {
  day: string;
  sessions: number;
  usedMs: number;
  openSessions: number;
}

/** Daily cap on cloud browser time. An open session counts as its full reservation. */
export class BrowserBudget {
  readonly #db: SqlDatabase;
  readonly #dailyCapMs: number;

  constructor(db: SqlDatabase, dailyCapMs: number) {
    this.#db = db;
    this.#dailyCapMs = dailyCapMs;
  }

  /** Returns false when this session could take today's total over the cap. */
  async reserve(id: string, ref: RunRef, maxMs: number): Promise<boolean> {
    const [rows] = await this.#db.batch([
      {
        sql: `INSERT INTO browser_usage (id, tenant_id, run_id, reserved_ms, opened_at)
          SELECT ?1, ?2, ?3, ?4, ${NOW}
          WHERE (SELECT COALESCE(SUM(CASE WHEN closed_at IS NULL THEN reserved_ms
              ELSE closed_at - opened_at END), 0)
            FROM browser_usage WHERE opened_at >= ${DAY_START}) + ?4 <= ?5
          RETURNING id`,
        params: [id, ref.tenantId, ref.runId, maxMs, this.#dailyCapMs],
      },
    ]);
    return rows?.length === 1;
  }

  async opened(id: string, providerSessionId: string): Promise<void> {
    await this.#db.batch([
      {
        sql: `UPDATE browser_usage SET provider_session_id = ?2, opened_at = ${NOW} WHERE id = ?1`,
        params: [id, providerSessionId],
      },
    ]);
  }

  async closed(id: string, reason: string): Promise<number> {
    const [rows] = await this.#db.batch([
      {
        sql: `UPDATE browser_usage SET closed_at = ${NOW}, close_reason = ?2
          WHERE id = ?1 AND closed_at IS NULL RETURNING closed_at - opened_at AS ms`,
        params: [id, reason],
      },
    ]);
    return Number(rows?.[0]?.ms ?? 0);
  }

  /** No browser was opened after all. */
  async cancel(id: string): Promise<void> {
    await this.#db.batch([
      {
        sql: 'DELETE FROM browser_usage WHERE id = ?1 AND provider_session_id IS NULL',
        params: [id],
      },
    ]);
  }

  async daily(limit = 14): Promise<DailyUsage[]> {
    const [rows] = await this.#db.batch([
      {
        sql: `SELECT date(opened_at / 1000, 'unixepoch') AS day, COUNT(*) AS sessions,
            SUM(COALESCE(closed_at, opened_at) - opened_at) AS used_ms,
            SUM(closed_at IS NULL) AS open_sessions
          FROM browser_usage GROUP BY day ORDER BY day DESC LIMIT ?1`,
        params: [limit],
      },
    ]);
    return (rows ?? []).map((row) => ({
      day: String(row.day),
      sessions: Number(row.sessions),
      usedMs: Number(row.used_ms),
      openSessions: Number(row.open_sessions),
    }));
  }
}
