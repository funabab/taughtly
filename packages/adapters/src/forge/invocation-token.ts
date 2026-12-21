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
  const token = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/i.exec(authorization ?? '')?.[1];
  if (!token) return null;
  const forge = await verify(token, forgeKeySource, FORGE_ISSUER, options.appId, 'forge');
  if (forge || !options.developmentJwks) return forge;
  const keys = createLocalJWKSet(JSON.parse(options.developmentJwks));
  return verify(token, keys, DEVELOPMENT_ISSUER, options.appId, 'development');
}

async function verify(
  token: string,
  keys: JWTVerifyGetKey,
  issuer: string,
  appId: string,
  kind: ForgeIdentity['issuer'],
): Promise<ForgeIdentity | null> {
  let app: ForgeAppClaim | undefined;
  try {
    const { payload } = await jwtVerify(token, keys, {
      issuer,
      audience: appId,
      algorithms: ['RS256'],
      requiredClaims: ['exp', 'iat'],
      maxTokenAge: '5 minutes',
      clockTolerance: 5,
    });
    app = payload.app as ForgeAppClaim | undefined;
  } catch {
    return null;
  }
  const installation = app?.installation?.id ?? app?.installationId;
  if (app?.id !== appId || typeof installation !== 'string') return null;
  if (!/^ari:cloud:ecosystem::installation\/[\w-]{1,100}$/.test(installation)) return null;
  // Development tokens can never reach a real installation's data.
  const tenantId = kind === 'forge' ? installation : `development:${installation}`;
  return { tenantId, environment: app.environment?.type ?? 'UNKNOWN', issuer: kind };
}

interface ForgeAppClaim {
  id?: string;
  installationId?: string;
  installation?: { id?: string };
  environment?: { type?: string };
}
