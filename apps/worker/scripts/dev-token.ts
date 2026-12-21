import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { exportJWK, generateKeyPair, importJWK, type JWK, SignJWT } from 'jose';

const DIR = join(import.meta.dirname, '../.dev');
const APP_ID = 'ari:cloud:ecosystem::app/e548f39a-0f03-48a1-94ff-c57feef5a63e';

/** Creates the local signing key once. The private key never leaves the ignored .dev folder. */
export async function developmentKey(): Promise<{ privateKey: JWK; publicJwks: string }> {
  const file = join(DIR, 'signing-key.json');
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    const pair = await generateKeyPair('RS256', { extractable: true });
    const publicKey = {
      ...(await exportJWK(pair.publicKey)),
      kid: 'dev',
      alg: 'RS256',
      use: 'sig',
    };
    const key = {
      privateKey: await exportJWK(pair.privateKey),
      publicJwks: JSON.stringify({ keys: [publicKey] }),
    };
    await mkdir(DIR, { recursive: true });
    await writeFile(file, JSON.stringify(key), { mode: 0o600 });
    return key;
  }
}

/** A stand-in for a Forge Invocation Token. The Worker keeps its data in separate tenants. */
export async function developmentToken(installation: string, claims: object = {}): Promise<string> {
  const { privateKey } = await developmentKey();
  return new SignJWT({
    app: {
      id: APP_ID,
      installation: { id: `ari:cloud:ecosystem::installation/${installation}` },
      environment: { type: 'DEVELOPMENT' },
    },
    ...claims,
  })
    .setProtectedHeader({ alg: 'RS256', kid: 'dev' })
    .setIssuer('taughtly/development-token')
    .setAudience(APP_ID)
    .setIssuedAt()
    .setExpirationTime('60s')
    .sign(await importJWK(privateKey, 'RS256'));
}

// `node scripts/dev-token.ts` prints the public key set for the DEVELOPMENT_JWKS setting.
if (import.meta.main) process.stdout.write((await developmentKey()).publicJwks);
