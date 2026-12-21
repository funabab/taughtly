import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import { beforeAll, expect, test } from 'vitest';
import { DEVELOPMENT_ISSUER, verifyForgeInvocation } from './invocation-token.js';

const appId = 'ari:cloud:ecosystem::app/test';
const installation = 'ari:cloud:ecosystem::installation/abc';
type Keys = Awaited<ReturnType<typeof generateKeyPair>>;
let forge: Keys;
let other: Keys;
let forgeSet: ReturnType<typeof createLocalJWKSet>;
let otherJwks: string;

const jwks = async (keys: Keys) => ({
  keys: [{ ...(await exportJWK(keys.publicKey)), kid: 'k', alg: 'RS256', use: 'sig' }],
});
beforeAll(async () => {
  forge = await generateKeyPair('RS256');
  other = await generateKeyPair('RS256');
  forgeSet = createLocalJWKSet(await jwks(forge));
  otherJwks = JSON.stringify(await jwks(other));
});

interface Change {
  iss?: string;
  aud?: string;
  app?: object;
  exp?: string;
  keys?: Keys;
}
async function token(change: Change = {}) {
  const app = change.app ?? { id: appId, installation: { id: installation } };
  const jwt = await new SignJWT({ app })
    .setProtectedHeader({ alg: 'RS256', kid: 'k' })
    .setIssuer(change.iss ?? 'forge/invocation-token')
    .setAudience(change.aud ?? appId)
    .setIssuedAt()
    .setExpirationTime(change.exp ?? '25s')
    .sign((change.keys ?? forge).privateKey);
  return `Bearer ${jwt}`;
}

test('derives the tenant from a valid token', async () => {
  expect(await verifyForgeInvocation(await token(), { appId }, forgeSet)).toMatchObject({
    tenantId: installation,
    issuer: 'forge',
  });
});

test('refuses everything else', async () => {
  const bad: Change[] = [
    { iss: 'someone-else' },
    { aud: 'ari:cloud:ecosystem::app/other' },
    { app: { id: 'ari:cloud:ecosystem::app/other', installation: { id: installation } } },
    { app: { id: appId } },
    { app: { id: appId, installation: { id: 'development:x' } } },
    { exp: '-1m' },
    { keys: other },
  ];
  for (const change of bad) {
    expect(await verifyForgeInvocation(await token(change), { appId }, forgeSet)).toBeNull();
  }
  for (const header of [null, '', 'Bearer x', 'Basic abc']) {
    expect(await verifyForgeInvocation(header, { appId }, forgeSet)).toBeNull();
  }
});

test('development tokens need an explicit key and stay in their own tenant', async () => {
  const dev = await token({ iss: DEVELOPMENT_ISSUER, keys: other });
  expect(await verifyForgeInvocation(dev, { appId }, forgeSet)).toBeNull();
  const options = { appId, developmentJwks: otherJwks };
  expect(await verifyForgeInvocation(dev, options, forgeSet)).toMatchObject({
    tenantId: `development:${installation}`,
  });
  const posing = await token({ keys: other });
  expect(await verifyForgeInvocation(posing, options, forgeSet)).toBeNull();
});
