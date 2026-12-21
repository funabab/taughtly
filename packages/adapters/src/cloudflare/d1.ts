import type { SqlDatabase, SqlRow, SqlStatement } from '../sql/database.js';

export class D1SqlDatabase implements SqlDatabase {
  readonly #db: D1Database;

  constructor(db: D1Database) {
    this.#db = db;
  }

  async batch(statements: SqlStatement[]): Promise<SqlRow[][]> {
    const results = await this.#db.batch<SqlRow>(
      statements.map(({ sql, params }) => this.#db.prepare(sql).bind(...params)),
    );
    return results.map((result) => result.results);
  }
}
