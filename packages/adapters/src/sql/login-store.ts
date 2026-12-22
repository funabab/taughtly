import type { LoginSummary, StoredLogin } from '@taughtly/contracts';
import { NOW, type SqlDatabase } from './database.js';

const MAX_TEXT = 500;

/**
 * Logins for sites behind a sign-in (ADR 0018). The username and password are encrypted together
 * with AES-GCM under a key only the runtime holds. The tenant, reference and origin are bound to the
 * ciphertext, so a row copied to another site or origin does not open.
 */
export class SqlLoginStore {
  readonly #db: SqlDatabase;
  readonly #key: Promise<CryptoKey>;

  /** `keyBase64`: 32 random bytes, base64. */
  constructor(db: SqlDatabase, keyBase64: string) {
    this.#db = db;
    this.#key = importKey(keyBase64);
    // A bad key fails the calls that need it, not the process.
    this.#key.catch(() => {});
  }

  /** Stores or replaces the login for one origin. Replacing keeps its reference, so skills keep working. */
  async save(
    tenantId: string,
    origin: string,
    login: StoredLogin,
    createdBy: string,
  ): Promise<LoginSummary> {
    if (!login.username || !login.password) throw new Error('A username and password are needed.');
    if (login.username.length > MAX_TEXT || login.password.length > MAX_TEXT) {
      throw new Error('The username or password is too long.');
    }
    const existing = await this.#row(
      'SELECT login_ref FROM stored_logins WHERE tenant_id = ?1 AND origin = ?2',
      [tenantId, origin],
    );
    const ref = existing ? String(existing.login_ref) : newLoginRef();
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ciphertext = new Uint8Array(
      await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv, additionalData: bound(tenantId, ref, origin) },
        await this.#key,
        new TextEncoder().encode(JSON.stringify([login.username, login.password])),
      ),
    );
    await this.#db.batch([
      {
        sql: `INSERT INTO stored_logins (tenant_id, login_ref, origin, iv, ciphertext, created_by, created_at)
          VALUES (?1, ?2, ?3, ?4, ?5, ?6, ${NOW})
          ON CONFLICT (tenant_id, login_ref) DO UPDATE SET
            iv = excluded.iv, ciphertext = excluded.ciphertext,
            created_by = excluded.created_by, created_at = excluded.created_at`,
        params: [tenantId, ref, origin, iv, ciphertext, createdBy],
      },
    ]);
    const saved = (await this.list(tenantId)).find((item) => item.login_ref === ref);
    if (!saved) throw new Error('The login was not saved.');
    return saved;
  }

  async list(tenantId: string): Promise<LoginSummary[]> {
    const [rows] = await this.#db.batch([
      {
        sql: `SELECT login_ref, origin, created_by, created_at FROM stored_logins
          WHERE tenant_id = ?1 ORDER BY origin`,
        params: [tenantId],
      },
    ]);
    return (rows ?? []).map((row) => ({
      login_ref: String(row.login_ref),
      origin: String(row.origin),
      created_by: String(row.created_by),
      created_at: new Date(Number(row.created_at)).toISOString(),
    }));
  }

  /** Deletes the only copy. Skills that use it then fail with LOGIN_MISSING. */
  async remove(tenantId: string, loginRef: string): Promise<boolean> {
    const [rows] = await this.#db.batch([
      {
        sql: 'DELETE FROM stored_logins WHERE tenant_id = ?1 AND login_ref = ?2 RETURNING login_ref',
        params: [tenantId, loginRef],
      },
    ]);
    return (rows?.length ?? 0) > 0;
  }

  /** Every login of a site, for uninstall. */
  async removeAll(tenantId: string): Promise<void> {
    await this.#db.batch([
      { sql: 'DELETE FROM stored_logins WHERE tenant_id = ?1', params: [tenantId] },
    ]);
  }

  /** Decrypts a login for a run. Null when it does not exist, is for another origin or will not open. */
  async open(tenantId: string, loginRef: string, origin: string): Promise<StoredLogin | null> {
    const row = await this.#row(
      `SELECT iv, ciphertext FROM stored_logins
        WHERE tenant_id = ?1 AND login_ref = ?2 AND origin = ?3`,
      [tenantId, loginRef, origin],
    );
    if (!row) return null;
    try {
      const plain = await crypto.subtle.decrypt(
        {
          name: 'AES-GCM',
          // Node's SQLite returns a Uint8Array, D1 an array of numbers.
          iv: new Uint8Array(row.iv as ArrayLike<number>),
          additionalData: bound(tenantId, loginRef, origin),
        },
        await this.#key,
        new Uint8Array(row.ciphertext as ArrayLike<number>),
      );
      const [username, password] = JSON.parse(new TextDecoder().decode(plain)) as [string, string];
      return { username, password };
    } catch {
      return null;
    }
  }

  async #row(sql: string, params: string[]) {
    const [rows] = await this.#db.batch([{ sql, params }]);
    return rows?.[0];
  }
}

/** `login_` and 26 random lowercase letters and digits: says nothing about the site or the person. */
export function newLoginRef(): string {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = crypto.getRandomValues(new Uint8Array(26));
  return `login_${Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join('')}`;
}

const bound = (tenantId: string, ref: string, origin: string) =>
  new TextEncoder().encode(JSON.stringify([tenantId, ref, origin]));

async function importKey(keyBase64: string): Promise<CryptoKey> {
  const raw = Uint8Array.from(atob(keyBase64), (c) => c.charCodeAt(0));
  if (raw.byteLength !== 32) throw new Error('LOGIN_KEY must be 32 bytes, base64.');
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
