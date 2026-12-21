import type { Server } from 'node:http';
import { createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import type { ContractRouterClient } from '@orpc/contract';
import { expect, type Page, test } from '@playwright/test';
import type { CaptureEvent, forgeCaptureContract } from '@taughtly/contracts';
import {
  type CaptureHarness,
  startCaptureHarness,
} from '../../../apps/worker/src/capture/testing.js';
import {
  agreeAndStart,
  buildExtension,
  type ExtensionBrowser,
  launchWithExtension,
  until,
} from './harness.js';
import { SECRETS, startShop } from './shop.js';

const SHOP = 'http://localhost:4811';
const OTHER_SITE = 'http://127.0.0.1:4811';
const API = 'http://localhost:4812';

let extensionPath: string;
let api: CaptureHarness;
let servers: Server[];
let browser: ExtensionBrowser;
let page: Page;
/** Every request body the extension sent. */
let received: string[];

test.describe.configure({ mode: 'default' });

test.beforeAll(async () => {
  extensionPath = buildExtension(API);
  api = await startCaptureHarness();
  const serve = api.fetch;
  api.fetch = async (request) => {
    if (request.method === 'POST' && request.url.includes('/capture/recorder/')) {
      received.push(await request.clone().text());
    }
    return serve(request);
  };
  servers = [await startShop(4811), await api.listen(4812)];
});

test.afterAll(async () => {
  for (const server of servers) server.close();
  await api.dispose();
});

test.beforeEach(async () => {
  received = [];
  browser = await launchWithExtension(extensionPath, [`${SHOP}/*`]);
  page = await browser.context.newPage();
  await page.goto(`${SHOP}/orders`);
});

test.afterEach(async () => {
  const events = JSON.stringify(await browser.events());
  await browser.close();
  // Holds for every test in this file, whatever it recorded.
  for (const [name, secret] of Object.entries(SECRETS)) {
    expect(events, name).not.toContain(secret);
    expect(received.join('\n'), name).not.toContain(secret);
  }
});

async function forgeClient(): Promise<ContractRouterClient<typeof forgeCaptureContract>> {
  const token = await api.signForgeToken({});
  return createORPCClient(
    new RPCLink({
      url: `${API}/capture/forge`,
      headers: { authorization: `Bearer ${token}` },
    }),
  );
}

const outline = (events: CaptureEvent[]) =>
  events.map((event) => {
    const name = 'target' in event ? event.target.name : event.page.path;
    if (event.type === 'gap') return `gap ${event.reason}`;
    if (!('value' in event)) return `${event.type} ${name}`;
    const { value } = event;
    return `${event.type} ${name} = ${value.state === 'text' ? value.text : `<${value.reason}>`}`;
  });

/** Uses the keyboard: Playwright's selectOption sends scripted events, which are ignored. */
async function chooseRegion(start: string) {
  await page.getByLabel('Region').pressSequentially(start);
}

async function waitForEvents(expected: string[]) {
  await expect.poll(async () => outline(await browser.events())).toEqual(expected);
}

test('pairs, records, reviews and sends one demonstration', async () => {
  const forge = await forgeClient();
  const { code } = await forge.pairing.create();

  const panel = await browser.openPanel(page);
  await panel.waitForText('Show a task once');
  await panel.click('Agree and continue');
  await panel.click('Connect to Jira');
  await panel.fill('Code from Jira', `${code.slice(0, 4)}-${code.slice(4)}`.toLowerCase());
  await panel.click('Connect');
  await panel.waitForText('demo.example');
  await panel.click('Start recording');
  await panel.waitForText('Pause');

  await page.getByLabel('Order number').fill('');
  await page.getByLabel('Order number').pressSequentially('A-1042');
  await chooseRegion('Am');
  await page.getByLabel('Include archived').check();
  await page.getByRole('button', { name: 'Find order' }).click();
  await page.waitForURL('**/order?**');
  await expect.poll(async () => (await browser.events()).at(-1)?.type).toBe('navigate');

  await panel.click('Mark the result');
  await panel.waitForText('Cancel marking');
  await page.locator('#date').click();
  await waitForEvents([
    'navigate /orders',
    'input Order number = A-1042',
    'select Region = Americas',
    'toggle Include archived orders',
    'click Find order',
    'navigate /order?number&region&archived&csrf',
    'result Delivery date = 29 December 2026',
  ]);

  await panel.click('Stop');
  await panel.waitForText('Check your steps');
  expect(received).toHaveLength(1); // Only the pairing request so far.

  await panel.fill('Task name', 'Look up an order');
  await panel.click('Delete step 4');
  await panel.click('Hide the value in step 3');
  await panel.click('Send to Taughtly');
  await panel.waitForText('Sent to Taughtly');
  expect(await browser.events()).toEqual([]);

  const [summary] = await forge.capture.list();
  if (!summary) throw new Error('Nothing was stored');
  const { recording } = await forge.capture.get({ captureId: summary.captureId });
  expect(recording.title).toBe('Look up an order');
  expect(recording.origins).toEqual([SHOP]);
  // The form has no name of its own, so the step carries the name of the section around it.
  expect(recording.events[3]).toMatchObject({ target: { within: 'Order search' } });
  expect(outline(recording.events)).toEqual([
    'navigate /orders',
    'input Order number = A-1042',
    'select Region = <user>',
    'click Find order',
    'navigate /order?number&region&archived&csrf',
    'result Delivery date = 29 December 2026',
  ]);

  await panel.click('Delete it now');
  await panel.waitForText('Deleted from Taughtly');
  expect(await forge.capture.list()).toEqual([]);
});

test('records nothing while paused, in another tab or on another site', async () => {
  const panel = await agreeAndStart(browser, page);
  await page.getByLabel('Order number').pressSequentially('B-2077');
  await panel.click('Pause');
  await panel.waitForText('Resume');
  const beforePause = ['navigate /orders', 'input Order number = B-2077', 'gap paused'];
  await waitForEvents(beforePause);

  await page.getByLabel('Order number').fill('');
  await page.getByLabel('Order number').pressSequentially(SECRETS.pausedText);
  await chooseRegion('Am');
  await page.getByLabel('Order number').fill('');

  await panel.click('Resume');
  await panel.waitForText('Pause');

  const other = await browser.context.newPage();
  await other.goto(`${SHOP}/orders`);
  await other.getByLabel('Order number').pressSequentially(SECRETS.otherTabText);
  await other.getByRole('button', { name: 'Find order' }).click();
  await other.close();

  await page.bringToFront();
  await page.goto(`${OTHER_SITE}/orders`);
  await panel.waitForText('Not recording');
  await page.getByLabel('Order number').pressSequentially(SECRETS.otherSiteText);
  await page.getByRole('button', { name: 'Find order' }).click();
  await page.waitForURL('**/order?**');

  await waitForEvents([...beforePause, 'gap other-site']);
  expect(JSON.stringify(await browser.events())).not.toContain('127.0.0.1');

  await page.goto(`${SHOP}/orders`);
  await panel.waitForText('Recording');
  await chooseRegion('Am');
  await waitForEvents([
    ...beforePause,
    'gap other-site',
    'navigate /orders',
    'select Region = Americas',
  ]);
});

test('records nothing on sign-in pages or while a password box is visible', async () => {
  await page.goto(`${SHOP}/account`);
  const panel = await agreeAndStart(browser, page);
  await waitForEvents(['navigate /account']);

  await page.locator('#open').click();
  await panel.waitForText('Not recording');
  await page.locator('#pw').pressSequentially(SECRETS.password);
  // Turning the box into plain text must not turn recording back on.
  await page.locator('#reveal').click();
  await page.locator('#pw').pressSequentially('-more');
  await page.locator('#pw').blur();
  await page.waitForTimeout(400);
  await waitForEvents(['navigate /account', 'click Change password', 'gap sign-in']);
  await page.locator('#close').click();
  await panel.waitForText('Mark the result');
  await expect.poll(() => panel.text()).not.toContain('Not recording');

  await page.locator('#signin').click();
  await page.waitForURL('**/login');
  await panel.waitForText('Not recording');
  await page.locator('#user').pressSequentially(SECRETS.username);
  await page.locator('#pass').pressSequentially(SECRETS.password);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.waitForURL('**/orders?');
  await waitForEvents([
    'navigate /account',
    'click Change password',
    'gap sign-in',
    'click Sign in again',
    'gap sign-in',
    'navigate /orders',
  ]);
});

test('covers secrets, contact details and query values before saving a step', async () => {
  await page.goto(`${SHOP}/account?token=${SECRETS.queryToken}`);
  const panel = await agreeAndStart(browser, page);
  await page.locator('#contact').pressSequentially(SECRETS.email);
  await page.locator('#card').pressSequentially(SECRETS.card);
  await page.locator('#note').pressSequentially(`use ${SECRETS.apiKey}`);
  await page.locator('#key').click();
  await page.locator('#spa').click();
  await page.frameLocator('iframe').locator('#chat').click();
  await waitForEvents([
    'navigate /account?token',
    'input Contact = [email]',
    'input Card number = <payment>',
    'input Delivery note = use [secret]',
    'click [secret]',
    'click Preferences',
    'navigate /account/preferences?token',
    'gap embedded-frame',
  ]);
  expect(await panel.text()).toContain('payment detail');
});

test('ignores events that the page makes up', async () => {
  await agreeAndStart(browser, page);
  await page.evaluate(() => {
    const field = document.querySelector<HTMLInputElement>('#number');
    if (!field) throw new Error('No field');
    field.focus();
    field.value = 'scripted';
    for (const type of ['input', 'change', 'focusout']) {
      field.dispatchEvent(new Event(type, { bubbles: true }));
    }
    document
      .querySelector('a')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  });
  await page.waitForTimeout(300);
  await page.goto(`${SHOP}/account`);
  await waitForEvents(['navigate /orders', 'navigate /account']);
});

test('gives back site access and leaves the page when recording stops', async () => {
  const siteAccess = () =>
    browser.worker.evaluate(
      // biome-ignore lint/suspicious/noExplicitAny: extension API inside the service worker
      async () => (await (globalThis as any).chrome.permissions.getAll()).origins,
    );
  const panel = await agreeAndStart(browser, page);
  expect(await siteAccess()).toEqual([`${SHOP}/*`]);
  await expect(page.locator('taughtly-recorder')).toBeAttached();

  await panel.click('Stop');
  await until(async () => (await siteAccess()).length === 0, 'site access to end');
  await expect(page.locator('taughtly-recorder')).not.toBeAttached();

  await panel.click('Discard recording');
  await panel.click('Discard');
  await browser.clickToolbarIcon(page);
  await panel.click('Start recording');
  await panel.waitForText('Pause');
  await page.getByLabel('Order number').pressSequentially('A-1042');
  await page.getByLabel('Region').focus();
  await waitForEvents(['navigate /orders', 'input Order number = A-1042']);
  await page.close();
  await panel.waitForText('the tab was closed');
  expect(await siteAccess()).toEqual([]);
});

test('keeps the connection token out of reach of page scripts', async () => {
  const { code } = await (await forgeClient()).pairing.create();
  const panel = await browser.openPanel(page);
  await panel.click('Agree and continue');
  await panel.click('Connect to Jira');
  await panel.fill('Code from Jira', code);
  await panel.click('Connect');
  await panel.waitForText('demo.example');
  await panel.click('Start recording');
  await panel.waitForText('Pause');
  const [readable] = await browser.worker.evaluate(async (url) => {
    // biome-ignore lint/suspicious/noExplicitAny: extension API inside the service worker
    const { chrome } = globalThis as any;
    const [tab] = await chrome.tabs.query({ url: `${url}/*` });
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () =>
        Promise.all(
          ['local', 'session'].map((area) =>
            // biome-ignore lint/suspicious/noExplicitAny: extension API inside the page script world
            (globalThis as any).chrome.storage[area].get().then(
              () => 'readable',
              () => 'blocked',
            ),
          ),
        ),
    });
    return results.map((result: { result: string[] }) => result.result);
  }, SHOP);
  expect(readable).toEqual(['blocked', 'blocked']);
});

test('explains a wrong pairing code', async () => {
  const panel = await browser.openPanel(page);
  await panel.click('Agree and continue');
  await panel.click('Connect to Jira');
  await panel.fill('Code from Jira', 'ZZZZ-ZZZZ');
  await panel.click('Connect');
  await panel.waitForText('That code is wrong, already used or older than 5 minutes');
});

test('sending without a result takes a second, deliberate press', async () => {
  const forge = await forgeClient();
  const { code } = await forge.pairing.create();
  const panel = await browser.openPanel(page);
  await panel.click('Agree and continue');
  await panel.click('Connect to Jira');
  await panel.fill('Code from Jira', code);
  await panel.click('Connect');
  await panel.click('Start recording');
  await panel.waitForText('Pause');
  await page.getByLabel('Order number').pressSequentially('A-1042');
  await page.getByRole('button', { name: 'Find order' }).click();
  await page.waitForURL('**/order?**');
  await panel.waitForText('Is the answer on the page?');
  await panel.click('Stop');
  await panel.waitForText('No result marked');
  await panel.fill('Task name', 'No answer here');

  await panel.click('Send to Taughtly');
  await panel.waitForText('Send without a result?');
  expect(received).toHaveLength(1); // Only the pairing request.
  await panel.click('Don’t send');
  await panel.click('Send to Taughtly');
  await panel.click('Send anyway');
  await panel.waitForText('Sent to Taughtly');
  const sent = (await forge.capture.list()).find(({ title }) => title === 'No answer here');
  if (!sent) throw new Error('Nothing was stored');
  await forge.capture.delete({ captureId: sent.captureId });
});
