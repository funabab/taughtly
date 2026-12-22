import { createLocalJWKSet, createRemoteJWKSet, type JWTVerifyGetKey, jwtVerify } from 'jose';

const FORGE_ISSUER = 'forge/invocation-token';
const FORGE_JWKS = new URL('https://forge.cdn.prod.atlassian-dev.net/.well-known/jwks.json');
const forgeKeys = createRemoteJWKSet(FORGE_JWKS);

/** Who is calling, taken only from a verified token. */
export interface ForgeIdentity {
  /** Forge installation. All stored data is keyed by it. */
  tenantId: string;
  environment: string;
  issuer: 'forge' | 'development';
}

export interface ForgeVerifierOptions {
  /** Our own app ID, from configuration and never from the token. */
  appId: string;
  /** Development deployments only: public keys that may sign test tokens. */
  developmentJwks?: string | undefined;
}

export const DEVELOPMENT_ISSUER = 'taughtly/development-token';

/** Returns null for anything that is not a valid token for this app. */
export async function verifyForgeInvocation(
  authorization: string | null,
  options: ForgeVerifierOptions,
  forgeKeySource: JWTVerifyGetKey = forgeKeys,
): Promise<ForgeIdentity | null> {
  const token = bearerToken(authorization);
  if (!token) return null;
  const claims = await verifyClaims(token, forgeKeySource, FORGE_ISSUER, options.appId);
  if (claims) return toIdentity(claims, 'forge');
  if (!options.developmentJwks) return null;
  const keys = createLocalJWKSet(JSON.parse(options.developmentJwks));
  const development = await verifyClaims(token, keys, DEVELOPMENT_ISSUER, options.appId);
  return development && toIdentity(development, 'development');
}

const toIdentity = (
  { app, installationId }: ForgeClaims & { installationId: string },
  issuer: ForgeIdentity['issuer'],
): ForgeIdentity => ({
  // Development tokens can never reach a real installation's data.
  tenantId: issuer === 'forge' ? installationId : `development:${installationId}`,
  environment: app?.environment?.type ?? 'UNKNOWN',
  issuer,
});

/** The person behind a request from the Forge UI. */
export interface ForgeCaller {
  installationId: string;
  accountId: string;
  /** Host of the Jira site, for display only. */
  site: string;
}

/**
 * For calls that act for one person. Needs a named person and accepts only tokens that Atlassian
 * signed: there is deliberately no way to pass a development key here.
 */
export async function verifyForgeCaller(
  authorization: string | null,
  appId: string,
  forgeKeySource: JWTVerifyGetKey = forgeKeys,
): Promise<ForgeCaller | null> {
  const token = bearerToken(authorization);
  const claims = token ? await verifyClaims(token, forgeKeySource, FORGE_ISSUER, appId) : null;
  if (!claims || typeof claims.principal !== 'string' || !claims.principal) return null;
  const { siteUrl } = claims.context ?? {};
  if (siteUrl !== undefined && !URL.canParse(siteUrl)) return null;
  return {
    installationId: claims.installationId,
    accountId: claims.principal,
    site: siteUrl ? new URL(siteUrl).host : 'Jira',
  };
}

/** A person who may approve a change, and the tenant their approval belongs to (ADR 0013). */
export interface Approver {
  tenantId: string;
  accountId: string;
}

/**
 * Only a token for a named person counts, and Forge names one only for calls from the app's own pages.
 * Rovo actions, MCP tools, schedules and Automation call without one, so they can never approve.
 * A development deployment also accepts development tokens with a principal, for tenants that are
 * kept apart from every real one.
 */
export async function verifyApprover(
  authorization: string | null,
  options: ForgeVerifierOptions,
  forgeKeySource: JWTVerifyGetKey = forgeKeys,
): Promise<Approver | null> {
  const caller = await verifyForgeCaller(authorization, options.appId, forgeKeySource);
  if (caller) return { tenantId: caller.installationId, accountId: caller.accountId };
  const token = bearerToken(authorization);
  if (!token || !options.developmentJwks) return null;
  const keys = createLocalJWKSet(JSON.parse(options.developmentJwks));
  const claims = await verifyClaims(token, keys, DEVELOPMENT_ISSUER, options.appId);
  if (!claims || typeof claims.principal !== 'string' || !claims.principal) return null;
  return { tenantId: `development:${claims.installationId}`, accountId: claims.principal };
}

const bearerToken = (authorization: string | null) =>
  /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/i.exec(authorization ?? '')?.[1];

interface ForgeClaims {
  app?: {
    id?: string;
    installationId?: string;
    installation?: { id?: string };
    environment?: { type?: string };
  };
  context?: { siteUrl?: string };
  principal?: unknown;
}

/** Every check that both kinds of caller share. */
async function verifyClaims(
  token: string,
  keys: JWTVerifyGetKey,
  issuer: string,
  appId: string,
): Promise<(ForgeClaims & { installationId: string }) | null> {
  if (!appId) return null;
  let claims: ForgeClaims;
  try {
    const { payload } = await jwtVerify(token, keys, {
      issuer,
      audience: appId,
      algorithms: ['RS256'],
      requiredClaims: ['exp', 'iat'],
      maxTokenAge: '5 minutes',
      clockTolerance: 5,
    });
    claims = payload as ForgeClaims;
  } catch {
    return null;
  }
  const installationId = claims.app?.installation?.id ?? claims.app?.installationId;
  if (claims.app?.id !== appId || typeof installationId !== 'string') return null;
  if (!/^ari:cloud:ecosystem::installation\/[\w-]{1,100}$/.test(installationId)) return null;
  return { ...claims, installationId };
}
