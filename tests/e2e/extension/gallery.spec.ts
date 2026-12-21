import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import type { ContractRouterClient } from '@orpc/contract';
import { expect, test } from '@playwright/test';
import type { forgeCaptureContract } from '@taughtly/contracts';
import { startCaptureHarness } from '../../../apps/worker/src/capture/testing.js';
import { buildExtension, launchWithExtension } from './harness.js';

/**
 * The recorder on the public practice site, doing the task from docs/submission/video.md. Saves the
 * pictures and the recording for the submission. Run by hand: GALLERY=<folder> pnpm exec playwright
 * test --project=extension gallery. The receiving service is a local copy, not the deployed one.
 */
const folder = process.env.GALLERY ?? '';
test.skip(!folder, 'Set GALLERY to a folder to take pictures');

const PORTAL = 'https://taughtly-dev-portal.cskwasu2019.workers.dev';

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
  await panel.send('Emulation.setDeviceMetricsOverride', {
    width: 399,
    height: 853,
    deviceScaleFactor: 2,
    mobile: false,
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
