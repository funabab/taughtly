export type SqlValue = string | number | null | ArrayBuffer | Uint8Array;
export type SqlRow = Record<string, unknown>;

export interface SqlStatement {
  sql: string;
  /** Bound to ?1, ?2 and so on. */
  params: SqlValue[];
}

/** A SQLite-compatible store. `batch` runs every statement in one transaction, or none of them. */
export interface SqlDatabase {
  batch(statements: SqlStatement[]): Promise<SqlRow[][]>;
}

/** Database clock in Unix milliseconds. One clock decides every lease and expiry. */
export const NOW = "CAST(unixepoch('subsec') * 1000 AS INTEGER)";
