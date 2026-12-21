import { healthSchema } from '@taughtly/contracts';
import { expect, test } from 'vitest';
import type { CaptureEnv } from './capture/handler.js';
import app from './index.js';

// These routes answer before any binding is used.
const env = {} as CaptureEnv;

test('reports health and rejects unknown paths', async () => {
  const health = await app.fetch(new Request('http://localhost/health'), env);
  expect(healthSchema.parse(await health.json())).toEqual({ service: 'worker', status: 'ok' });
  expect((await app.fetch(new Request('http://localhost/other'), env)).status).toBe(404);
});
