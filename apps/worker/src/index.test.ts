import { healthSchema } from '@taughtly/contracts';
import { expect, test, vi } from 'vitest';

vi.mock('cloudflare:workers', () => ({ DurableObject: class {} }));
vi.mock('@cloudflare/playwright', () => ({}));
const { default: app } = await import('./index.js');

const ctx = {
  waitUntil() {},
  passThroughOnException() {},
  props: {},
} as unknown as ExecutionContext;
const get = async (path: string, env = {}) =>
  app.fetch(new Request(`http://localhost${path}`), env as Env, ctx);

test('reports health and rejects unknown paths', async () => {
  const health = await (await get('/health')).json();
  expect(healthSchema.parse(health)).toEqual({ service: 'worker', status: 'ok' });
  expect((await get('/other')).status).toBe(404);
});

test('the run API answers nothing without a valid token', async () => {
  const response = await get('/v1/runs/00000000-0000-0000-0000-000000000000', {
    FORGE_APP_ID: 'app',
  });
  expect(response.status).toBe(401);
  expect(await response.json()).toMatchObject({ ok: false, error: { code: 'UNAUTHENTICATED' } });
});
