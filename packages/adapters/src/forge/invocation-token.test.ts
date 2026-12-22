import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import { beforeAll, expect, test } from 'vitest';
import {
  DEVELOPMENT_ISSUER,
  verifyApprover,
  verifyForgeCaller,
  verifyForgeInvocation,
} from './invocation-token.js';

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
  issuedAt?: number;
  claims?: object;
}
async function token(change: Change = {}) {
  const app = change.app ?? { id: appId, installation: { id: installation } };
  const jwt = await new SignJWT({ app, ...change.claims })
    .setProtectedHeader({ alg: 'RS256', kid: 'k' })
    .setIssuer(change.iss ?? 'forge/invocation-token')
    .setAudience(change.aud ?? appId)
    .setIssuedAt(change.issuedAt)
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

const badTokens = (): Change[] => [
  { iss: 'someone-else' },
  { aud: 'ari:cloud:ecosystem::app/other' },
  { app: { id: 'ari:cloud:ecosystem::app/other', installation: { id: installation } } },
  { app: { id: appId } },
  { app: { id: appId, installation: { id: 'development:x' } } },
  { exp: '-1m' },
  { exp: '1h', issuedAt: Math.floor(Date.now() / 1000) - 6 * 60 },
  { keys: other },
];

test('refuses everything else', async () => {
  for (const change of badTokens()) {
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

const person = { principal: 'user-a', context: { siteUrl: 'https://demo.example' } };

test('names the person behind a Forge UI call', async () => {
  expect(await verifyForgeCaller(await token({ claims: person }), appId, forgeSet)).toEqual({
    installationId: installation,
    accountId: 'user-a',
    site: 'demo.example',
  });
});

test('refuses a UI call without a person, from a development key, or with any other fault', async () => {
  const bad: Change[] = [
    {},
    { claims: { principal: '' } },
    { claims: { principal: { accountId: 'user-a' } } },
    { claims: { ...person, context: { siteUrl: 'not a url' } } },
    { claims: person, iss: DEVELOPMENT_ISSUER, keys: other },
    { claims: person, iss: DEVELOPMENT_ISSUER },
    ...badTokens().map((change) => ({ ...change, claims: person })),
  ];
  for (const change of bad) {
    expect(await verifyForgeCaller(await token(change), appId, forgeSet)).toBeNull();
  }
  expect(await verifyForgeCaller(await token({ claims: person }), '', forgeSet)).toBeNull();
});

test('only a token that names a person can approve a change', async () => {
  const options = { appId, developmentJwks: otherJwks };
  const person = await token({ claims: { principal: 'person-1' } });
  expect(await verifyApprover(person, options, forgeSet)).toEqual({
    tenantId: installation,
    accountId: 'person-1',
  });
  // A Rovo action, schedule or Automation call carries no principal.
  expect(await verifyApprover(await token(), options, forgeSet)).toBeNull();
  const development = await token({
    iss: DEVELOPMENT_ISSUER,
    keys: other,
    claims: { principal: 'tester' },
  });
  expect(await verifyApprover(development, options, forgeSet)).toEqual({
    tenantId: `development:${installation}`,
    accountId: 'tester',
  });
  // Without the development keys, a development token counts for nothing.
  expect(await verifyApprover(development, { appId }, forgeSet)).toBeNull();
});
