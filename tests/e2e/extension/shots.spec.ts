import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import type { ContractRouterClient } from '@orpc/contract';
import { test } from '@playwright/test';
import type { forgeCaptureContract } from '@taughtly/contracts';
import { startCaptureHarness } from '../../../apps/worker/src/capture/testing.js';
import { buildExtension, launchWithExtension } from './harness.js';
import { SECRETS, startShop } from './shop.js';

// Pictures of every panel state, for design review and the store listing. Run with SHOTS=<folder>.
const folder = process.env.SHOTS ?? '';
test.skip(!folder, 'Set SHOTS to a folder to take pictures');

test('pictures', async () => {
  const api = await startCaptureHarness();
  const servers = [await startShop(4811), await api.listen(4812)];
  const browser = await launchWithExtension(buildExtension('http://localhost:4812'), [
    'http://localhost:4811/*',
  ]);
  const page = await browser.context.newPage();
  await page.goto('http://localhost:4811/orders');
  const panel = await browser.openPanel(page);
  mkdirSync(folder, { recursive: true });
  const shot = async (name: string) => {
    await page.waitForTimeout(300);
    for (const value of ['light', 'dark']) {
      await panel.send('Emulation.setEmulatedMedia', {
        features: [{ name: 'prefers-color-scheme', value }],
      });
      await page.waitForTimeout(80);
      writeFileSync(join(folder, `${name}-${value}.png`), await panel.screenshot());
    }
    writeFileSync(join(folder, `${name}-page.png`), await page.screenshot());
  };

  await panel.waitForText('Agree');
  await shot('1-consent');
  await panel.click('Agree and continue');
  await shot('2-ready');
  await panel.click('Connect to Jira');
  await panel.fill('Code from Jira', 'zzzz-zzzz');
  await panel.click('Connect');
  await panel.waitForText('That code');
  await shot('3-connect');
  const forge: ContractRouterClient<typeof forgeCaptureContract> = createORPCClient(
    new RPCLink({
      url: 'http://localhost:4812/capture/forge',
      headers: { authorization: `Bearer ${await api.signForgeToken({})}` },
    }),
  );
  await panel.fill('Code from Jira', (await forge.pairing.create()).code);
  await panel.click('Connect');
  await panel.waitForText('demo.example');
  await panel.click('Start recording');
  await panel.waitForText('Pause');
  await page.getByLabel('Order number').pressSequentially('A-1042');
  await page.getByLabel('Region').pressSequentially('Am');
  await page.getByRole('button', { name: 'Find order' }).click();
  await page.waitForURL('**/order?**');
  await panel.waitForText('Find order');
  await shot('4-recording');
  await panel.click('Mark the result');
  await panel.waitForText('Cancel marking');
  await page.locator('#date').hover();
  await shot('5-marking');
  await page.locator('#date').click();
  await page.getByRole('link', { name: 'Account' }).click();
  await page.locator('#contact').pressSequentially(SECRETS.email);
  await page.locator('#card').pressSequentially(SECRETS.card);
  await page.locator('#signin').click();
  await panel.waitForText('Not recording');
  await shot('6-sign-in');
  await panel.click('Pause');
  await shot('7-paused');
  await panel.click('Stop');
  await panel.waitForText('Check your steps');
  await panel.fill('Task name', 'Look up a delivery date');
  await shot('8-review');
  await panel.click('Name or note');
  await panel.evaluate(`document.querySelector('form').scrollIntoView({ block: 'center' })`);
  await shot('9-edit');
  await panel.click('Cancel');
  await panel.click('Send to Taughtly');
  await panel.waitForText('Sent to Taughtly');
  await shot('10-sent');
  await browser.close();
  for (const server of servers) server.close();
  await api.dispose();
});
