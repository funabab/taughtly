import { D1SqlDatabase } from '@taughtly/adapters/cloudflare';
import { type ProofKind, SqlProofStore } from '@taughtly/adapters/sql';
import type { RunRef } from '@taughtly/contracts';

/** How long a proof link works. The picture itself is deleted with its run after 30 days. */
export const PROOF_LINK_MS = 7 * 24 * 60 * 60_000;
const PATH = '/v1/proofs/';

export interface ProofLink {
  url: string;
  expires_at: string;
}

const encoder = new TextEncoder();
const toBase64Url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
const fromBase64Url = (text: string) =>
  Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));

const signingKey = (secret: string) =>
  crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
    'verify',
  ]);

/**
 * A link that opens one run's picture until it expires. It names the tenant, the run and the expiry,
 * and is signed with `secret`, so it can be neither guessed nor changed.
 */
export async function signProofLink(
  secret: string,
  origin: string,
  ref: RunRef,
  now = Date.now(),
  kind: ProofKind = 'after',
): Promise<ProofLink> {
  const expiresAt = now + PROOF_LINK_MS;
  // Links from before ADR 0013 have three parts and always mean `after`.
  const parts =
    kind === 'after'
      ? [ref.tenantId, ref.runId, expiresAt]
      : [ref.tenantId, ref.runId, expiresAt, kind];
  const payload = toBase64Url(encoder.encode(JSON.stringify(parts)));
  const signature = new Uint8Array(
    await crypto.subtle.sign('HMAC', await signingKey(secret), encoder.encode(payload)),
  );
  return {
    url: `${origin}${PATH}${payload}.${toBase64Url(signature)}`,
    expires_at: new Date(expiresAt).toISOString(),
  };
}

/** The run a link opens, or null when it is altered, unsigned or expired. */
export async function readProofLink(
  secret: string,
  token: string,
  now = Date.now(),
): Promise<(RunRef & { kind: ProofKind }) | null> {
  const [payload, signature, extra] = token.split('.');
  if (!payload || !signature || extra !== undefined) return null;
  try {
    const valid = await crypto.subtle.verify(
      'HMAC',
      await signingKey(secret),
      fromBase64Url(signature),
      encoder.encode(payload),
    );
    if (!valid) return null;
    const [tenantId, runId, expiresAt, kind = 'after', ...rest] = JSON.parse(
      new TextDecoder().decode(fromBase64Url(payload)),
    );
    if (typeof tenantId !== 'string' || typeof runId !== 'string') return null;
    if (typeof expiresAt !== 'number' || expiresAt <= now) return null;
    if ((kind !== 'after' && kind !== 'before') || rest.length) return null;
    return { tenantId, runId, kind };
  } catch {
    return null;
  }
}

/** A link for a run that has a picture, or null. Without a signing key there are no links. */
export async function proofLinkFor(
  env: Pick<Env, 'DB' | 'PROOF_LINK_KEY'>,
  origin: string,
  ref: RunRef,
  kind: ProofKind = 'after',
): Promise<ProofLink | null> {
  if (!env.PROOF_LINK_KEY) return null;
  if (!(await new SqlProofStore(new D1SqlDatabase(env.DB), kind).has(ref))) return null;
  return signProofLink(env.PROOF_LINK_KEY, origin, ref, Date.now(), kind);
}

const headers = {
  'cache-control': 'private, no-store',
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'x-robots-tag': 'noindex',
  'content-security-policy': "default-src 'none'",
};

/** GET /v1/proofs/{token}. Every refusal looks the same, so a link reveals nothing. */
export async function handleProof(request: Request, env: Env): Promise<Response | null> {
  const { pathname } = new URL(request.url);
  if (!pathname.startsWith(PATH)) return null;
  const missing = () => new Response('Not found', { status: 404, headers });
  if (request.method !== 'GET' || !env.PROOF_LINK_KEY) return missing();
  const link = await readProofLink(env.PROOF_LINK_KEY, pathname.slice(PATH.length));
  if (!link) return missing();
  const { kind, ...ref } = link;
  const proof = await new SqlProofStore(new D1SqlDatabase(env.DB), kind).get(ref);
  if (!proof) return missing();
  return new Response(proof.image, {
    headers: { ...headers, 'content-type': proof.contentType },
  });
}
