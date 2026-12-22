import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { DEVELOPMENT_ISSUER } from '@taughtly/adapters/forge';
import { healthSchema } from '@taughtly/contracts';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { expect, test, vi } from 'vitest';
import { unstable_readConfig as readConfig } from 'wrangler';
import { PURGE_SCHEDULE } from './schedules.js';

const purge = vi.hoisted(() => vi.fn());
const purgeRuns = vi.hoisted(() => vi.fn());
const recover = vi.hoisted(() => vi.fn());
vi.mock('cloudflare:workers', () => ({ DurableObject: class {} }));
vi.mock('@cloudflare/playwright', () => ({}));
vi.mock('./runs/jobs.js', () => ({
  consumeRuns: vi.fn(),
  recoverRuns: recover,
  purgeFinishedRuns: purgeRuns,
}));
vi.mock('./capture/handler.js', async (original) => ({
  ...(await original<typeof import('./capture/handler.js')>()),
  purgeCaptures: purge,
}));
const { default: app, ...classes } = await import('./index.js');
const { handleRuns } = await import('./runs/api.js');

const call = async (path: string, method = 'GET') =>
  app.fetch(new Request(`http://localhost${path}`, { method }), { FORGE_APP_ID: 'app' } as Env);

test('the entry file exports only what `wrangler dev` accepts', () => {
  for (const value of Object.values(classes)) expect(value).toBeTypeOf('function');
});

test('reports health and rejects unknown paths', async () => {
  const health = await (await call('/health')).json();
  expect(healthSchema.parse(health)).toEqual({ service: 'worker', status: 'ok' });
  expect((await call('/other')).status).toBe(404);
});

test('neither API answers without a valid token', async () => {
  const run = await call('/v1/runs/00000000-0000-0000-0000-000000000000');
  expect(run.status).toBe(401);
  expect(await run.json()).toMatchObject({ ok: false, error: { code: 'UNAUTHENTICATED' } });
  expect((await call('/capture/forge/capture/list', 'POST')).status).toBe(401);
});

const configPath = fileURLToPath(new URL('../wrangler.jsonc', import.meta.url).href);
const configOf = (env: string) => readConfig({ config: configPath, env });

test.each(['dev', 'production'])('each schedule in %s starts its own job', async (name) => {
  vi.clearAllMocks();
  const crons = configOf(name).triggers.crons ?? [];
  expect(crons).toHaveLength(2);
  expect(crons).toContain(PURGE_SCHEDULE);
  for (const cron of crons) await app.scheduled({ cron } as ScheduledController, {} as Env);
  expect(purge).toHaveBeenCalledTimes(1);
  expect(purgeRuns).toHaveBeenCalledTimes(1);
  expect(recover).toHaveBeenCalledTimes(1);
});

test('a failed cleanup is reported and does not stop the other one', async () => {
  vi.clearAllMocks();
  purge.mockRejectedValueOnce(new Error('capture database is down'));
  const run = app.scheduled({ cron: PURGE_SCHEDULE } as ScheduledController, {} as Env);
  await expect(run).rejects.toThrow('capture database is down');
  expect(purgeRuns).toHaveBeenCalledTimes(1);
});

test('production has its own resources and refuses development tokens', async () => {
  const dev = configOf('dev');
  const production = configOf('production');
  const resources = (config: typeof dev) => [
    config.name,
    ...config.d1_databases.map((db) => db.database_name),
    ...(config.queues.producers ?? []).map((producer) => producer.queue),
    ...(config.queues.consumers ?? []).flatMap((c) => [c.queue, c.dead_letter_queue]),
    ...config.ratelimits.map((limit) => limit.namespace_id),
  ];
  const shared = resources(production).filter((name) => resources(dev).includes(name));
  expect(shared).toEqual([]);
  expect(Object.keys(production.vars).sort()).toEqual([
    'BROWSER_DAILY_CAP_SECONDS',
    'FORGE_APP_ID',
    'PRACTICE_ORIGINS',
  ]);

  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const appId = String(production.vars.FORGE_APP_ID);
  const token = await new SignJWT({
    app: { id: appId, installationId: 'ari:cloud:ecosystem::installation/test' },
  })
    .setProtectedHeader({ alg: 'RS256', kid: 'dev' })
    .setIssuer(DEVELOPMENT_ISSUER)
    .setAudience(appId)
    .setIssuedAt()
    .setExpirationTime('1m')
    .sign(privateKey);
  const jwks = JSON.stringify({ keys: [{ ...(await exportJWK(publicKey)), kid: 'dev' }] });
  const status = async (vars: object) => {
    const request = new Request('http://localhost/v1/none', {
      headers: { authorization: `Bearer ${token}` },
    });
    return (await handleRuns(request, vars as Env)).status;
  };
  // The same token passes with the development secret, so the refusal below is about the settings.
  expect(await status({ ...dev.vars, DEVELOPMENT_JWKS: jwks })).toBe(404);
  expect(await status(production.vars)).toBe(401);
});

test('the Forge app and the recorder use the address of the matching worker', async () => {
  const read = (path: string) =>
    readFile(fileURLToPath(new URL(`../../${path}`, import.meta.url).href), 'utf8');
  const address = (name: string) => `https://${configOf(name).name}.cskwasu2019.workers.dev`;
  const manifest = await read('forge/manifest.yml');
  const forge = JSON.parse(await read('forge/package.json')).scripts;
  const recorder = JSON.parse(await read('browser-extension/package.json')).scripts;
  expect(manifest).toContain(`default: ${address('dev')}\n`);
  // biome-ignore lint/suspicious/noTemplateCurlyInString: the Forge CLI replaces this, not JavaScript.
  expect(manifest).toContain('baseUrl: ${TAUGHTLY_API_URL}\n');
  expect(forge['deploy:production']).toContain(`TAUGHTLY_API_URL=${address('production')} `);
  expect(recorder['zip:dev']).toContain(`WXT_API_URL=${address('dev')} `);
  expect(recorder['zip:production']).toContain(`WXT_API_URL=${address('production')} `);
});
