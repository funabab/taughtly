import type { ForgeCaller } from '@taughtly/adapters/forge';
import {
  CAPTURE_LIMITS,
  type CaptureRecording,
  type CaptureSummary,
  type Connection,
  PAIRING_CODE_ALPHABET,
  PAIRING_CODE_LENGTH,
  PAIRING_LIMITS,
  type Pairing,
} from '@taughtly/contracts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** Ended pairings are kept this long so a person can see what was connected. */
export const PAIRING_HISTORY_DAYS = 30;

const iso = (ms: number) => new Date(ms).toISOString();

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function generateCode(): string {
  // Bytes past the last whole multiple are skipped so every character is equally likely.
  const limit = 256 - (256 % PAIRING_CODE_ALPHABET.length);
  let code = '';
  while (code.length < PAIRING_CODE_LENGTH) {
    for (const byte of crypto.getRandomValues(new Uint8Array(PAIRING_CODE_LENGTH))) {
      if (byte < limit && code.length < PAIRING_CODE_LENGTH) {
        code += PAIRING_CODE_ALPHABET[byte % PAIRING_CODE_ALPHABET.length];
      }
    }
  }
  return code;
}

function generateToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

/** Whose data a request may touch. Always taken from verified credentials. */
type Owner = Pick<ForgeCaller, 'installationId' | 'accountId'>;

export interface Session extends Owner, Connection {}

interface CaptureRow {
  id: string;
  recording_id: string;
  title: string;
  origins: string;
  event_count: number;
  recording: string;
  recording_hash: string;
  created_at: number;
  expires_at: number;
}

function toSummary(row: CaptureRow): CaptureSummary {
  return {
    captureId: row.id,
    recordingId: row.recording_id,
    title: row.title,
    origins: JSON.parse(row.origins) as string[],
    eventCount: row.event_count,
    createdAt: iso(row.created_at),
    expiresAt: iso(row.expires_at),
  };
}

/** Pairings and captures in D1. Every read and write is scoped to one installation and person. */
export class CaptureStore {
  constructor(
    private readonly db: D1Database,
    private readonly now: () => number = Date.now,
  ) {}

  async createCode(caller: ForgeCaller): Promise<{ code: string; expiresAt: string }> {
    const now = this.now();
    const code = generateCode();
    const expiresAt = now + PAIRING_LIMITS.codeMinutes * MINUTE;
    await this.db.batch([
      // Only the newest code works.
      this.db
        .prepare(
          'DELETE FROM pairings WHERE installation_id = ? AND account_id = ? AND paired_at IS NULL',
        )
        .bind(caller.installationId, caller.accountId),
      this.db
        .prepare(
          `INSERT INTO pairings
             (id, installation_id, account_id, site, code_hash, code_expires_at, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          crypto.randomUUID(),
          caller.installationId,
          caller.accountId,
          caller.site,
          await sha256(code),
          expiresAt,
          now,
        ),
    ]);
    return { code, expiresAt: iso(expiresAt) };
  }

  /** Swaps a code for a token. The single conditional update makes the code work exactly once. */
  async pair(
    code: string,
    device: string,
    extensionOrigin: string,
  ): Promise<(Connection & { token: string }) | null> {
    const now = this.now();
    const token = generateToken();
    const expiresAt = now + PAIRING_LIMITS.sessionHours * HOUR;
    const row = await this.db
      .prepare(
        `UPDATE pairings
            SET paired_at = ?1, device = ?2, extension_origin = ?3, token_hash = ?4,
                token_expires_at = ?5
          WHERE code_hash = ?6 AND paired_at IS NULL AND revoked_at IS NULL
            AND code_expires_at > ?1
          RETURNING id, site`,
      )
      .bind(now, device, extensionOrigin, await sha256(token), expiresAt, await sha256(code))
      .first<{ id: string; site: string }>();
    return row && { pairingId: row.id, site: row.site, expiresAt: iso(expiresAt), token };
  }

  async authenticate(token: string, extensionOrigin: string): Promise<Session | null> {
    const row = await this.db
      .prepare(
        `UPDATE pairings SET last_used_at = ?1
          WHERE token_hash = ?2 AND extension_origin = ?3 AND revoked_at IS NULL
            AND token_expires_at > ?1
          RETURNING id, installation_id, account_id, site, token_expires_at`,
      )
      .bind(this.now(), await sha256(token), extensionOrigin)
      .first<{
        id: string;
        installation_id: string;
        account_id: string;
        site: string;
        token_expires_at: number;
      }>();
    return (
      row && {
        pairingId: row.id,
        installationId: row.installation_id,
        accountId: row.account_id,
        site: row.site,
        expiresAt: iso(row.token_expires_at),
      }
    );
  }

  async listPairings(owner: Owner): Promise<Pairing[]> {
    const { results } = await this.db
      .prepare(
        `SELECT id, device, paired_at, token_expires_at, last_used_at FROM pairings
          WHERE installation_id = ? AND account_id = ? AND paired_at IS NOT NULL
            AND revoked_at IS NULL AND token_expires_at > ?
          ORDER BY paired_at DESC LIMIT 50`,
      )
      .bind(owner.installationId, owner.accountId, this.now())
      .all<{
        id: string;
        device: string;
        paired_at: number;
        token_expires_at: number;
        last_used_at: number | null;
      }>();
    return results.map((row) => ({
      pairingId: row.id,
      device: row.device,
      pairedAt: iso(row.paired_at),
      expiresAt: iso(row.token_expires_at),
      lastUsedAt: row.last_used_at === null ? null : iso(row.last_used_at),
    }));
  }

  async revokePairing(owner: Owner, pairingId: string): Promise<boolean> {
    const { meta } = await this.db
      .prepare(
        `UPDATE pairings SET revoked_at = ?
          WHERE id = ? AND installation_id = ? AND account_id = ? AND revoked_at IS NULL`,
      )
      .bind(this.now(), pairingId, owner.installationId, owner.accountId)
      .run();
    return meta.changes > 0;
  }

  /** Returns null when the recording id was already used for different content. */
  async saveCapture(owner: Owner, recording: CaptureRecording): Promise<CaptureSummary | null> {
    const now = this.now();
    const body = JSON.stringify(recording);
    const hash = await sha256(body);
    await this.db
      .prepare(
        `INSERT INTO captures
           (id, recording_id, installation_id, account_id, title, origins, event_count, recording,
            recording_hash, created_at, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (installation_id, account_id, recording_id) DO NOTHING`,
      )
      .bind(
        crypto.randomUUID(),
        recording.recordingId,
        owner.installationId,
        owner.accountId,
        recording.title,
        JSON.stringify(recording.origins),
        recording.events.length,
        body,
        hash,
        now,
        now + CAPTURE_LIMITS.retentionDays * DAY,
      )
      .run();
    const row = await this.db
      .prepare(
        'SELECT * FROM captures WHERE installation_id = ? AND account_id = ? AND recording_id = ?',
      )
      .bind(owner.installationId, owner.accountId, recording.recordingId)
      .first<CaptureRow>();
    return row && row.recording_hash === hash ? toSummary(row) : null;
  }

  async listCaptures(owner: Owner): Promise<CaptureSummary[]> {
    const { results } = await this.db
      .prepare(
        `SELECT * FROM captures
          WHERE installation_id = ? AND account_id = ? AND expires_at > ?
          ORDER BY created_at DESC LIMIT 100`,
      )
      .bind(owner.installationId, owner.accountId, this.now())
      .all<CaptureRow>();
    return results.map(toSummary);
  }

  async getCapture(
    owner: Owner,
    captureId: string,
  ): Promise<(CaptureSummary & { recording: CaptureRecording }) | null> {
    const row = await this.db
      .prepare(
        `SELECT * FROM captures
          WHERE id = ? AND installation_id = ? AND account_id = ? AND expires_at > ?`,
      )
      .bind(captureId, owner.installationId, owner.accountId, this.now())
      .first<CaptureRow>();
    return row && { ...toSummary(row), recording: JSON.parse(row.recording) as CaptureRecording };
  }

  async deleteCapture(owner: Owner, captureId: string): Promise<boolean> {
    const { meta } = await this.db
      .prepare('DELETE FROM captures WHERE id = ? AND installation_id = ? AND account_id = ?')
      .bind(captureId, owner.installationId, owner.accountId)
      .run();
    return meta.changes > 0;
  }

  /** Deletes expired recordings, unused codes and old pairing history. */
  async purge(): Promise<void> {
    const now = this.now();
    const history = now - PAIRING_HISTORY_DAYS * DAY;
    await this.db.batch([
      this.db.prepare('DELETE FROM captures WHERE expires_at <= ?').bind(now),
      this.db
        .prepare('DELETE FROM pairings WHERE paired_at IS NULL AND code_expires_at <= ?')
        .bind(now),
      this.db
        .prepare('DELETE FROM pairings WHERE token_expires_at <= ?1 OR revoked_at <= ?1')
        .bind(history),
    ]);
  }
}
