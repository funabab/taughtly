import { readdir, readFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import { fileURLToPath } from 'node:url';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import { getPlatformProxy } from 'wrangler';
import { type CaptureEnv, handleCapture } from './handler.js';

const migrations = fileURLToPath(
  new URL('../../../../infrastructure/migrations/capture/', import.meta.url).href,
);

/**
 * A local capture API for tests: real worker code and a real local D1 database, but Forge tokens
 * are signed with a throwaway key instead of Atlassian's.
 */
export async function startCaptureHarness() {
  const platform = await getPlatformProxy<CaptureEnv>({
    configPath: fileURLToPath(new URL('../../wrangler.jsonc', import.meta.url).href),
    environment: 'dev',
    persist: false,
    remoteBindings: false,
  });
  const { env } = platform;
  for (const file of (await readdir(migrations)).filter((name) => name.endsWith('.sql')).sort()) {
    const sql = (await readFile(`${migrations}${file}`, 'utf8')).replace(/^--.*$/gm, '');
    for (const statement of sql.split(';')) {
      if (statement.trim()) await env.CAPTURE_DB.prepare(statement).run();
    }
  }

  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const forgeKeys = createLocalJWKSet({
    keys: [{ ...(await exportJWK(publicKey)), kid: 'test', alg: 'RS256' }],
  });

  let clock: number | null = null;
  const options = { forgeKeys, now: () => clock ?? Date.now() };

  return {
    env,
    fetch: async (request: Request) =>
      (await handleCapture(request, env, options)) ?? new Response('Not found', { status: 404 }),
    /** Moves the server clock. Forge token expiry still follows real time. */
    setClock(ms: number | null) {
      clock = ms;
    },
    signForgeToken(claims: {
      user?: string;
      installation?: string;
      audience?: string;
      issuer?: string;
      appId?: string;
      expiresAt?: string;
      key?: CryptoKey;
    }) {
      return new SignJWT({
        app: {
          id: claims.appId ?? env.FORGE_APP_ID,
          installationId: `ari:cloud:ecosystem::installation/${claims.installation ?? 'a'}`,
        },
        context: { cloudId: 'cloud-a', siteUrl: 'https://demo.example' },
        principal: claims.user ?? 'user-a',
      })
        .setProtectedHeader({ alg: 'RS256', kid: 'test' })
        .setIssuer(claims.issuer ?? 'forge/invocation-token')
        .setAudience(claims.audience ?? env.FORGE_APP_ID)
        .setIssuedAt()
        .setExpirationTime(claims.expiresAt ?? '1m')
        .sign(claims.key ?? privateKey);
    },
    async listen(port: number): Promise<Server> {
      const server = createServer(async (incoming, outgoing) => {
        const chunks: Buffer[] = [];
        for await (const chunk of incoming) chunks.push(chunk as Buffer);
        const response = await this.fetch(
          new Request(`http://localhost:${port}${incoming.url}`, {
            method: incoming.method ?? 'GET',
            headers: incoming.headers as Record<string, string>,
            ...(chunks.length > 0 && { body: Buffer.concat(chunks) }),
          }),
        );
        outgoing.writeHead(response.status, Object.fromEntries(response.headers));
        outgoing.end(Buffer.from(await response.arrayBuffer()));
      });
      await new Promise<void>((resolve) => server.listen(port, resolve));
      return server;
    },
    dispose: () => platform.dispose(),
  };
}

export type CaptureHarness = Awaited<ReturnType<typeof startCaptureHarness>>;
