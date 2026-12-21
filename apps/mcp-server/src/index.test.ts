import { healthSchema } from '@skillforge/contracts';
import { expect, test } from 'vitest';
import app from './index.js';

test('reports health and rejects unknown paths', async () => {
  const health = await app.fetch(new Request('http://localhost/health')).json();
  expect(healthSchema.parse(health)).toEqual({ service: 'mcp-server', status: 'ok' });
  expect(app.fetch(new Request('http://localhost/other')).status).toBe(404);
});
