import { createRemoteJWKSet, type JWTVerifyGetKey, jwtVerify } from 'jose';
import { z } from 'zod';

// https://developer.atlassian.com/platform/forge/remote/essentials/#verifying-remote-requests
const FORGE_ISSUER = 'forge/invocation-token';
const forgeKeys = createRemoteJWKSet(
  new URL('https://forge.cdn.prod.atlassian-dev.net/.well-known/jwks.json'),
);

const claimsSchema = z.object({
  app: z.object({ id: z.string(), installationId: z.string().min(1) }),
  context: z.object({ siteUrl: z.url().optional() }).optional(),
  principal: z.string().min(1),
});

/** The person and installation a request acts for. Always derived on the server, never from input. */
export interface Owner {
  installationId: string;
  accountId: string;
}

export interface ForgeCaller extends Owner {
  site: string;
}

/** Returns the caller of a Forge UI request, or null when the token cannot be trusted. */
export async function verifyForgeToken(
  authorization: string | null,
  appId: string,
  keys: JWTVerifyGetKey = forgeKeys,
): Promise<ForgeCaller | null> {
  const token = authorization?.match(/^Bearer (.+)$/i)?.[1];
  if (!token || !appId) return null;
  try {
    const { payload } = await jwtVerify(token, keys, {
      issuer: FORGE_ISSUER,
      audience: appId,
      algorithms: ['RS256'],
      requiredClaims: ['exp', 'iat'],
    });
    const claims = claimsSchema.parse(payload);
    if (claims.app.id !== appId) return null;
    return {
      installationId: claims.app.installationId,
      accountId: claims.principal,
      site: claims.context?.siteUrl ? new URL(claims.context.siteUrl).host : 'Jira',
    };
  } catch {
    return null;
  }
}
