import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { healthSchema } from '@taughtly/contracts';
import { expect, test, vi } from 'vitest';

const purge = vi.hoisted(() => vi.fn());
const recover = vi.hoisted(() => vi.fn());
vi.mock('cloudflare:workers', () => ({ DurableObject: class {} }));
vi.mock('@cloudflare/playwright', () => ({}));
vi.mock('./runs/jobs.js', () => ({ consumeRuns: vi.fn(), recoverRuns: recover }));
vi.mock('./capture/handler.js', async (original) => ({
  ...(await original<typeof import('./capture/handler.js')>()),
  purgeCaptures: purge,
}));
const { default: app } = await import('./index.js');
const { PURGE_SCHEDULE } = await import('./schedules.js');

const call = async (path: string, method = 'GET') =>
  app.fetch(new Request(`http://localhost${path}`, { method }), { FORGE_APP_ID: 'app' } as Env);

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

test('each configured schedule starts its own job', async () => {
  const config = await readFile(
    fileURLToPath(new URL('../wrangler.jsonc', import.meta.url).href),
    'utf8',
  );
  const crons = JSON.parse(/"crons": (\[.*\])/.exec(config)?.[1] ?? '[]') as string[];
  expect(crons).toHaveLength(2);
  for (const cron of crons) await app.scheduled({ cron } as ScheduledController, {} as Env);
  expect(crons).toContain(PURGE_SCHEDULE);
  expect(purge).toHaveBeenCalledTimes(1);
  expect(recover).toHaveBeenCalledTimes(1);
});
