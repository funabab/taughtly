import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { expect, test } from '@playwright/test';
import {
  type CaptureHarness,
  startCaptureHarness,
} from '../../../apps/worker/src/capture/testing.js';

/**
 * The built Forge UI and the real `requestRemote`, against the real worker code. Jira's side of the
 * bridge is a stand-in: it adds a token signed with a test key, as Jira adds one signed by Atlassian.
 */
const FORGE = join(import.meta.dirname, '../../../apps/forge');
const HOST = 'https://forge-ui.example';
const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
};

let api: CaptureHarness;

test.beforeAll(async () => {
  execFileSync('pnpm', ['exec', 'vite', 'build', 'ui'], { cwd: FORGE, stdio: 'pipe' });
  api = await startCaptureHarness();
});
test.afterAll(() => api.dispose());

test('a person connects a recorder from Jira, sees it, and disconnects it', async ({ page }) => {
  await page.route(`${HOST}/**`, async (route) => {
    const { pathname } = new URL(route.request().url());
    const file = pathname === '/' ? '/index.html' : pathname;
    const body = await readFile(join(FORGE, 'ui/dist', file)).catch(() => null);
    if (body) await route.fulfill({ body, contentType: TYPES[extname(file)] ?? 'text/plain' });
    else await route.fulfill({ status: 404 });
  });
  await page.exposeFunction(
    'jiraFetchRemote',
    async (init: { path: string; method: string; body: string; headers: [string, string][] }) => {
      const headers = new Headers(init.headers);
      headers.set('authorization', `Bearer ${await api.signForgeToken({ user: 'forge-user' })}`);
      const response = await api.fetch(
        new Request(`https://api.example${init.path}`, {
          method: init.method,
          headers,
          body: init.body,
        }),
      );
      return {
        body: await response.text(),
        status: response.status,
        headers: Object.fromEntries(response.headers),
      };
    },
  );
  await page.addInitScript(() => {
    const answers: Record<string, unknown> = {
      'skills.list': { ok: true, data: { accountId: 'forge-user', skills: [] } },
      'agentCalls.list': { ok: true, data: [] },
    };
    Object.assign(window, {
      __bridge: {
        // biome-ignore lint/suspicious/noExplicitAny: stands in for Jira's untyped bridge
        callBridge: async (name: string, payload: any) => {
          if (name === 'invoke') return answers[payload.functionKey];
          if (name === 'fetchRemote') {
            const { remoteKey, fetchRequestInit } = payload;
            if (remoteKey !== 'taughtly-api') throw new Error(`Unknown remote ${remoteKey}`);
            // biome-ignore lint/suspicious/noExplicitAny: added by the test above
            return (window as any).jiraFetchRemote(fetchRequestInit);
          }
          return undefined;
        },
      },
    });
  });

  await page.goto(`${HOST}/`);
  await page.getByRole('button', { name: 'Connect recorder' }).click();
  await expect(page.getByText('None right now.')).toBeVisible();
  await page.getByRole('button', { name: 'Get code' }).click();
  const shown = await page.getByText(/^[2-9A-Z]{4}-[2-9A-Z]{4}$/).innerText();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/forge-code.png` });

  const pair = await api.fetch(
    new Request('https://api.example/capture/recorder/pair', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: `chrome-extension://${'a'.repeat(32)}`,
      },
      body: JSON.stringify({ json: { code: shown, device: 'Chrome on macOS' } }),
    }),
  );
  expect(pair.status).toBe(200);
  const { json } = await pair.json();

  await expect(page.getByRole('cell', { name: 'Chrome on macOS' })).toBeVisible({ timeout: 8000 });
  await expect(page.getByText(shown)).toBeHidden();
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/forge-paired.png` });

  await page.getByRole('button', { name: 'Disconnect' }).click();
  await expect(page.getByText('None right now.')).toBeVisible();
  const after = await api.fetch(
    new Request('https://api.example/capture/recorder/connection', {
      method: 'POST',
      headers: {
        origin: `chrome-extension://${'a'.repeat(32)}`,
        authorization: `Bearer ${json.token}`,
      },
    }),
  );
  expect(after.status).toBe(401);
});
