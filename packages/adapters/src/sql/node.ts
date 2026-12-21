import { DatabaseSync } from 'node:sqlite';
import type { SqlDatabase, SqlRow, SqlStatement } from './database.js';

/** Node's built-in SQLite. Used by tests and by a future self-hosted Node runtime. */
export class NodeSqlDatabase implements SqlDatabase {
  readonly #db: DatabaseSync;

  constructor(path = ':memory:') {
    this.#db = new DatabaseSync(path);
  }

  exec(sql: string): void {
    this.#db.exec(sql);
  }

  async batch(statements: SqlStatement[]): Promise<SqlRow[][]> {
    this.#db.exec('BEGIN IMMEDIATE');
    try {
      const results = statements.map(
        ({ sql, params }) => this.#db.prepare(sql).all(...(params as never[])) as SqlRow[],
      );
      this.#db.exec('COMMIT');
      return results;
    } catch (error) {
      this.#db.exec('ROLLBACK');
      throw error;
    }
  }
}
