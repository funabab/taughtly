// Scoped external-client access for the MCP server (V08, SF-49).
//
// Tokens are opaque bearer strings. Only their SHA-256 hash is stored, and
// the store is consulted on every request, so expiry and revocation take
// effect immediately (docs/integrations.md section 9.3, docs/security.md).
// Denial reasons are distinguished internally for tests and audit logs; the
// HTTP layer always answers a generic invalid_token challenge so callers
// cannot probe which check failed.

import type { AccessGrant, AccessTokenStorePort, Clock, McpAction } from '@taughtly/contracts';
import { randomHex, sha256Hex } from './hash.js';

export type AccessDenialReason =
  'missing_token' | 'unknown_token' | 'revoked_token' | 'expired_token';

export type AccessAuthentication =
  { ok: true; grant: AccessGrant } | { ok: false; reason: AccessDenialReason };

export function grantIsUsable(grant: AccessGrant, nowSeconds: number): AccessDenialReason | null {
  if (grant.revokedAt !== null) {
    return 'revoked_token';
  }
  if (grant.expiresAt <= nowSeconds) {
    return 'expired_token';
  }
  return null;
}

/** Resolve and revalidate a presented bearer token against the store. */
export async function authenticateAccessToken(
  token: string | null | undefined,
  store: AccessTokenStorePort,
  clock: Clock,
): Promise<AccessAuthentication> {
  if (token === null || token === undefined || token.length === 0) {
    return { ok: false, reason: 'missing_token' };
  }
  const grant = await store.resolveByHash(await sha256Hex(token));
  if (grant === null) {
    return { ok: false, reason: 'unknown_token' };
  }
  const denial = grantIsUsable(grant, clock());
  if (denial !== null) {
    return { ok: false, reason: denial };
  }
  return { ok: true, grant };
}

/** Fresh grant lookup by token id (used by the per-request server factory). */
export async function resolveUsableGrant(
  tokenId: string,
  store: AccessTokenStorePort,
  clock: Clock,
): Promise<AccessGrant | null> {
  const grant = await store.resolveByTokenId(tokenId);
  if (grant === null || grantIsUsable(grant, clock()) !== null) {
    return null;
  }
  return grant;
}

export interface IssuedToken {
  token: string;
  grant: AccessGrant;
}

export interface IssueTokenInput {
  tenantId: string;
  clientId: string;
  skillIds: string[];
  actions: McpAction[];
  expiresAt: number;
  /** Fixed token for development fixtures. Production tokens are generated. */
  token?: string;
  tokenId?: string;
}

/**
 * Development in-memory token store. The real implementation persists
 * grants behind the same port (Forge policy + D1 secret metadata, see
 * docs/architecture.md); this one exists so the spike runs locally with
 * no bindings. Never use it beyond localhost.
 */
export class InMemoryAccessTokenStore implements AccessTokenStorePort {
  readonly #byHash = new Map<string, AccessGrant>();
  readonly #byTokenId = new Map<string, AccessGrant>();

  async issue(input: IssueTokenInput): Promise<IssuedToken> {
    const token = input.token ?? `tkn_${randomHex(24)}`;
    const grant: AccessGrant = {
      tokenId: input.tokenId ?? `tok_${randomHex(8)}`,
      tenantId: input.tenantId,
      clientId: input.clientId,
      skillIds: [...input.skillIds],
      actions: [...input.actions],
      expiresAt: input.expiresAt,
      revokedAt: null,
    };
    const hash = await sha256Hex(token);
    this.#byHash.set(hash, grant);
    this.#byTokenId.set(grant.tokenId, grant);
    return { token, grant: cloneGrant(grant) };
  }

  resolveByHash(tokenHash: string): Promise<AccessGrant | null> {
    const grant = this.#byHash.get(tokenHash);
    return Promise.resolve(grant === undefined ? null : cloneGrant(grant));
  }

  resolveByTokenId(tokenId: string): Promise<AccessGrant | null> {
    const grant = this.#byTokenId.get(tokenId);
    return Promise.resolve(grant === undefined ? null : cloneGrant(grant));
  }

  revoke(tokenId: string, revokedAt: number): Promise<void> {
    const grant = this.#byTokenId.get(tokenId);
    if (grant !== undefined && grant.revokedAt === null) {
      grant.revokedAt = revokedAt;
    }
    return Promise.resolve();
  }
}

function cloneGrant(grant: AccessGrant): AccessGrant {
  return { ...grant, skillIds: [...grant.skillIds], actions: [...grant.actions] };
}
