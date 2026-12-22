import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import type { ContractRouterClient } from '@orpc/contract';
import { expect, test } from '@playwright/test';
import type { CaptureRecording, forgeCaptureContract } from '@taughtly/contracts';
import { startCaptureHarness } from '../../../apps/worker/src/capture/testing.js';
import { compileRecording } from '../../../packages/skill-compiler/src/index.js';
import { buildExtension, launchWithExtension } from './harness.js';

/**
 * The recorder on the public practice site and the Taughtly page, doing the task from
 * docs/submission/video.md. Saves the screens for docs/submission/pictures. Run by hand:
 * GALLERY=<folder> pnpm exec playwright test --project=extension gallery
 *
 * The receiving service is a local copy. The page is the built Forge UI outside Jira, with skills
 * kept in memory. It stops before a test run, so no result is ever made up.
 */
const folder = process.env.GALLERY ?? '';
test.skip(!folder, 'Set GALLERY to a folder to take pictures');

const PORTAL = 'https://supplier-demo.devfunsho.me';

/** The same shape as the recorder pictures, at twice the pixels. */
const SCREEN = { viewport: { width: 1280, height: 853 }, deviceScaleFactor: 2 };

test.describe.configure({ mode: 'serial' });

test('the supplier order recording from the video script', async () => {
  const api = await startCaptureHarness();
  const server = await api.listen(4812);
  const browser = await launchWithExtension(
    buildExtension('http://localhost:4812'),
    [`${PORTAL}/*`],
    ['--force-device-scale-factor=2'],
  );
  const page = await browser.context.newPage();
  await page.goto(`${PORTAL}/orders`);
  const panel = await browser.openPanel(page);
  await page.setViewportSize({ width: 880, height: 853 });
  const panelHeight = (height: number) =>
    panel.send('Emulation.setDeviceMetricsOverride', {
      width: 399,
      height,
      deviceScaleFactor: 2,
      mobile: false,
    });
  await panelHeight(853);
  await panel.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-color-scheme', value: 'light' }],
  });
  mkdirSync(folder, { recursive: true });
  const shot = async (name: string) => {
    await page.waitForTimeout(400);
    writeFileSync(join(folder, `${name}-page.png`), await page.screenshot());
    writeFileSync(join(folder, `${name}-panel.png`), await panel.screenshot());
  };

  await panel.click('Agree and continue');
  const forge: ContractRouterClient<typeof forgeCaptureContract> = createORPCClient(
    new RPCLink({
      url: 'http://localhost:4812/capture/forge',
      headers: { authorization: `Bearer ${await api.signForgeToken({})}` },
    }),
  );
  await panel.click('Connect to Jira');
  await panel.fill('Code from Jira', (await forge.pairing.create()).code);
  await panel.click('Connect');
  await panel.waitForText('Start recording');
  await panel.click('Start recording');
  await panel.waitForText('Pause');
  await page.getByLabel('Order number').pressSequentially('PO-1001');
  await page.getByRole('button', { name: 'Find order' }).click();
  await page.waitForURL('**/orders?**');
  await panel.waitForText('Is the answer on the page?');
  await shot('record');

  await panel.click('Mark the result');
  await panel.waitForText('Cancel marking');
  await page.getByTestId('order-id').click();
  await panel.waitForText('Result marked');
  await panel.click('Mark another result');
  await panel.waitForText('Cancel marking');
  await page.getByTestId('order-status').hover();
  await shot('mark');
  await page.getByTestId('order-status').click();
  await panel.waitForText('Delivered');
  // A shorter window for the thumbnail, so the panel has no empty part.
  await panelHeight(668);
  await shot('marked');
  await panelHeight(853);
  await panel.click('Stop');
  await panel.waitForText('Check your steps');
  await panel.fill('Task name', 'Look up a supplier order');
  await panel.evaluate('document.activeElement.blur()');
  await shot('review');
  await panel.click('Send to Taughtly');
  await panel.waitForText('Sent to Taughtly');

  const [sent] = await forge.capture.list();
  expect(sent?.title).toBe('Look up a supplier order');
  const { recording } = await forge.capture.get({ captureId: sent?.captureId ?? '' });
  writeFileSync(join(folder, 'recording.json'), JSON.stringify(recording, null, 2));
  await browser.close();
  server.close();
  await api.dispose();
});

test('the Taughtly page with that recording, and with the sample skill', async ({ browser }) => {
  const page = await browser.newPage(SCREEN);
  const FORGE = join(import.meta.dirname, '../../../apps/forge');
  const HOST = 'https://forge-ui.example';
  const TYPES: Record<string, string> = {
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.css': 'text/css',
  };
  execFileSync('pnpm', ['exec', 'vite', 'build', 'ui'], { cwd: FORGE, stdio: 'pipe' });
  const recording: CaptureRecording = JSON.parse(
    readFileSync(join(folder, 'recording.json'), 'utf8'),
  );
  const skills: object[] = [];
  const answers: Record<string, (payload: never) => unknown> = {
    'skills.list': () => ({ accountId: 'demo', skills }),
    'skills.create': ({ contract }) => {
      const skill = {
        contract,
        contractHash: '',
        ownerAccountId: 'demo',
        status: 'draft',
        test: { status: 'untested' },
        revision: 1,
        updatedAt: recording.endedAt,
      };
      skills.push(skill);
      return skill;
    },
    'recordings.compile': () => compileRecording(recording),
    'agentCalls.list': () => [],
    '/capture/forge/pairing/list': () => [],
    '/capture/forge/capture/list': () => [
      {
        captureId: recording.recordingId,
        title: recording.title,
        origins: recording.origins,
        eventCount: recording.events.length,
        createdAt: recording.endedAt,
        expiresAt: recording.endedAt,
      },
    ],
    '/capture/forge/capture/get': () => ({ recording }),
  };
  await page.route(`${HOST}/**`, async (route) => {
    const { pathname } = new URL(route.request().url());
    const file = pathname === '/' ? '/index.html' : pathname;
    const body = await readFile(join(FORGE, 'ui/dist', file)).catch(() => null);
    if (body) await route.fulfill({ body, contentType: TYPES[extname(file)] ?? 'text/plain' });
    else await route.fulfill({ status: 404 });
  });
  await page.exposeFunction('answer', (name: string, payload: never) => answers[name]?.(payload));
  await page.addInitScript(() => {
    Object.assign(window, {
      __bridge: {
        // biome-ignore lint/suspicious/noExplicitAny: stands in for Jira's untyped bridge
        callBridge: async (name: string, payload: any) => {
          // biome-ignore lint/suspicious/noExplicitAny: added by the test above
          const { answer } = window as any;
          if (name === 'invoke') {
            return { ok: true, data: await answer(payload.functionKey, payload.payload) };
          }
          if (name === 'fetchRemote') {
            const json = await answer(payload.fetchRequestInit.path, null);
            return {
              body: JSON.stringify({ json }),
              status: 200,
              headers: { 'content-type': 'application/json' },
            };
          }
          return undefined;
        },
      },
    });
  });
  const shot = async (name: string) => {
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.screenshot({ path: join(folder, `${name}.png`) });
  };

  await page.goto(`${HOST}/`);
  await page.getByRole('button', { name: 'Connect recorder' }).click();
  await page.getByRole('button', { name: 'Create a skill from Look up a supplier order' }).click();
  const points = page.getByRole('checkbox', { name: /^Ask for/ });
  await expect(points).toHaveCount(1);
  await points.check();
  await expect(page.getByText('All checked')).toBeVisible();
  await shot('draft');
  await page.getByRole('button', { name: 'Save and test' }).click();
  await expect(page.getByRole('heading', { name: 'Expected results' })).toBeVisible();
  await page.getByLabel('Order number').first().fill('PO-2002');
  await page.getByLabel('Order number').last().fill('PO-2002');
  await page.getByLabel('Delivery status').fill('In transit');
  await expect(page.getByRole('button', { name: 'Run test' })).toBeEnabled();
  await shot('test');

  // The judge guide's path without the recorder.
  await page.getByRole('button', { name: 'Skill library' }).click();
  await page.getByRole('button', { name: 'Create skill' }).click();
  await page.getByRole('button', { name: 'Fill in a sample skill' }).click();
  await page.getByRole('button', { name: 'Save and test' }).click();
  await expect(page.getByRole('heading', { name: /Check supplier order status/ })).toBeVisible();
  await expect(page.getByLabel('Expected delivery')).toBeVisible();
});

test('the drawings from the landing page', async ({ browser }) => {
  const page = await browser.newPage(SCREEN);
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto('http://localhost:3000/');
  await page.locator('#ask').scrollIntoViewIfNeeded();
  // The background lines and the trail from the section above would be cut off at the edges.
  await page.addStyleTag({ content: '.strands, #ask > svg, .turn { visibility: hidden }' });
  await page.waitForTimeout(800);
  await page.locator('#ask .wrap').screenshot({ path: join(folder, 'ask.png') });
});
