import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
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

/** A made-up https address, so pictures show what a person would see. */
const SHOP = 'https://harbour-supply.example';

function certificate() {
  const directory = mkdtempSync(join(tmpdir(), 'taughtly-cert-'));
  const [key, cert] = [join(directory, 'key.pem'), join(directory, 'cert.pem')];
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-days',
      '1',
      '-subj',
      '/CN=harbour-supply.example',
      '-keyout',
      key,
      '-out',
      cert,
    ],
    { stdio: 'ignore' },
  );
  return { key: readFileSync(key, 'utf8'), cert: readFileSync(cert, 'utf8') };
}

test('pictures', async () => {
  const api = await startCaptureHarness();
  const servers = [await startShop(4811, certificate()), await api.listen(4812)];
  const browser = await launchWithExtension(
    buildExtension('http://localhost:4812'),
    [`${SHOP}/*`],
    [
      `--host-resolver-rules=MAP ${new URL(SHOP).host} 127.0.0.1:4811`,
      '--ignore-certificate-errors',
    ],
  );
  const page = await browser.context.newPage();
  await page.goto(`${SHOP}/orders`);
  const panel = await browser.openPanel(page);
  mkdirSync(folder, { recursive: true });
  const shot = async (name: string) => {
    await page.waitForTimeout(300);
    for (const value of ['light', 'dark']) {
      await panel.send('Emulation.setEmulatedMedia', {
        features: [{ name: 'prefers-color-scheme', value }],
      });
      await page.waitForTimeout(300);
      writeFileSync(join(folder, `${name}-${value}.png`), await panel.screenshot());
    }
    writeFileSync(join(folder, `${name}-page.png`), await page.screenshot());
  };

  // Store pictures are 1280 x 800: the page and the panel as they sit side by side in Chrome.
  const tile = await browser.context.newPage();
  await tile.setViewportSize({ width: 1280, height: 800 });
  await page.bringToFront();
  await page.setViewportSize({ width: 880, height: 800 });
  await panel.send('Emulation.setDeviceMetricsOverride', {
    width: 399,
    height: 800,
    deviceScaleFactor: 1,
    mobile: false,
  });
  const store = async (name: string, theme = 'light') => {
    await panel.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-color-scheme', value: theme }],
    });
    await page.waitForTimeout(400);
    const pictures = [await page.screenshot({ scale: 'css' }), await panel.screenshot()];
    const [left, right] = pictures.map(
      (data) => `data:image/png;base64,${data.toString('base64')}`,
    );
    await tile.setContent(
      `<body style="margin:0;display:flex;background:#c8c8c8"><img src="${left}" width="880" height="800"><img src="${right}" width="399" height="800" style="margin-left:1px">`,
    );
    writeFileSync(join(folder, `store-${name}.png`), await tile.screenshot({ scale: 'css' }));
  };

  await panel.waitForText('Agree');
  await store('4-you-choose');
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
  await store('1-record');
  await shot('4-recording');
  await panel.click('Stop');
  await panel.waitForText('No result marked');
  await panel.evaluate(`document.activeElement.blur()`);
  await shot('4b-no-result');
  await panel.fill('Task name', 'Look up a delivery date');
  await panel.click('Send to Taughtly');
  await panel.waitForText('Send anyway');
  await shot('4c-send-anyway');
  await panel.click('Don’t send');
  await panel.click('Mark the result');
  await panel.waitForText('Cancel marking');
  await page.mouse.click(5, 5);
  await panel.waitForText('Nothing marked');
  await shot('4d-refused');
  await panel.click('Cancel marking');
  await tile.bringToFront();
  await panel.waitForText('Go to the recorded tab');
  await shot('4e-other-tab');
  await page.bringToFront();
  await panel.click('Mark the result');
  await panel.waitForText('Cancel marking');
  await page.locator('#date').hover();
  await store('2-mark');
  await store('2-mark-dark', 'dark');
  await shot('5-marking');
  await page.locator('#date').click();
  await panel.waitForText('Result marked');
  await shot('5b-marked');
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
  await panel.evaluate(`document.activeElement.blur()`);
  await panel.evaluate(`document.querySelector('main').scrollTop = 420`);
  await store('3-review');
  await panel.evaluate(`document.querySelector('main').scrollTop = 0`);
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
