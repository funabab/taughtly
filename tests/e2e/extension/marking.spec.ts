import type { Server } from 'node:http';
import { expect, type Page, test } from '@playwright/test';
import type { CaptureEvent } from '@taughtly/contracts';
import {
  agreeAndStart,
  buildExtension,
  type ExtensionBrowser,
  launchWithExtension,
  type Panel,
} from './harness.js';
import { startShop } from './shop.js';

/**
 * Marking a result the way people do it: early, slowly, clumsily, twice. Runs on the sample shop, or
 * on the public practice portal with PORTAL=1.
 */
const PORTAL = 'https://taughtly-dev-portal.cskwasu2019.workers.dev';
const [SITE, PATH] = process.env.PORTAL
  ? [PORTAL, '/orders']
  : ['http://localhost:4811', '/parcels'];

let extensionPath: string;
let server: Server;
let browser: ExtensionBrowser;
let page: Page;
let panel: Panel;

test.beforeAll(async () => {
  extensionPath = buildExtension('http://localhost:4812');
  server = await startShop(4811);
});
test.afterAll(() => {
  server.close();
});

test.beforeEach(async () => {
  browser = await launchWithExtension(extensionPath, [`${SITE}/*`]);
  page = await browser.context.newPage();
  await page.goto(`${SITE}${PATH}`);
  panel = await agreeAndStart(browser, page);
  await page.getByLabel('Order number').first().pressSequentially('PO-1001');
});
test.afterEach(() => browser.close());

async function find() {
  await page.getByRole('button', { name: 'Find order' }).click();
  await page.waitForURL(`**${PATH}?**`);
  await panel.waitForText('Is the answer on the page?');
  await expect.poll(async () => (await browser.events()).at(-1)?.type).toBe('navigate');
}

async function mark(button = 'Mark the result') {
  await panel.click(button);
  await panel.waitForText('Cancel marking');
  await expect(page.getByTestId('order-status')).toBeVisible();
  // Nobody moves from the panel to the page faster than this.
  await page.waitForTimeout(500);
}

async function drag(id: string, by: { x: number; y: number }) {
  const box = await page.getByTestId(id).boundingBox();
  if (!box) throw new Error(`${id} is not on the page`);
  const [x, y] = [box.x + 1, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + by.x, y + by.y, { steps: 8 });
  await page.mouse.up();
}

const results = (events: CaptureEvent[]) =>
  events.flatMap((event) =>
    event.type === 'result' && event.value.state === 'text'
      ? [`${event.target.tag} ${event.target.name}: ${event.value.text}`]
      : [],
  );

/** The results, and no stray click left behind by marking them. */
async function expectResults(...expected: string[]) {
  await expect.poll(async () => results(await browser.events())).toEqual(expected);
  await page.waitForTimeout(200);
  const clicks = (await browser.events()).filter(({ type }) => type === 'click');
  expect(clicks).toHaveLength(1);
}

const STATUS = 'dd Delivery status: Delivered';

test('pressed before the results page has opened', async () => {
  await page.getByRole('button', { name: 'Find order' }).click({ noWaitAfter: true });
  await panel.click('Mark the result');
  await page.waitForURL(`**${PATH}?**`);
  await panel.waitForText('Cancel marking');
  await page.getByTestId('order-status').click();
  await expectResults(STATUS);
});

test('the script missed the results page while it was opening', async () => {
  await browser.worker.evaluate(() => {
    // biome-ignore lint/suspicious/noExplicitAny: extension API inside the service worker
    const { scripting } = (globalThis as any).chrome;
    const inject = scripting.executeScript;
    scripting.executeScript = async () => {
      scripting.executeScript = inject;
      throw new Error('The page is not ready');
    };
  });
  await find();
  await expect(page.locator('taughtly-recorder')).toBeAttached();
  await mark();
  await page.getByTestId('order-status').click();
  await expectResults(STATUS);
});

test('a slow click that slips a little', async () => {
  await find();
  await mark();
  const box = await page.getByTestId('order-status').boundingBox();
  if (!box) throw new Error('No status');
  await page.mouse.move(box.x + 20, box.y + 20);
  await page.mouse.down();
  await page.waitForTimeout(900);
  await page.mouse.move(box.x + 25, box.y + 22);
  await page.mouse.up();
  await expectResults(STATUS);
  await panel.waitForText('Result marked: Delivery status Delivered');
});

test('a drag over the text', async () => {
  await find();
  await mark();
  await drag('order-status', { x: 120, y: 2 });
  await expectResults(STATUS);
});

test('a drag that stops short or runs into the next line', async () => {
  await find();
  await mark();
  await drag('order-status', { x: 45, y: 0 });
  await expectResults(STATUS);
  await mark('Mark another result');
  const box = await page.getByTestId('order-expected').boundingBox();
  await drag('order-expected', { x: 120, y: (box?.height ?? 0) / 2 + 3 });
  await expectResults(STATUS, 'dd Expected delivery: 2026-12-14');
});

test('a drag over two values is refused instead of guessing', async () => {
  await find();
  await mark();
  const from = await page.getByTestId('order-status').boundingBox();
  const to = await page.getByTestId('order-expected').boundingBox();
  if (!from || !to) throw new Error('No values');
  await drag('order-status', { x: 60, y: to.y + to.height / 2 - from.y - from.height / 2 });
  await panel.waitForText('whole section');
  await expectResults();
  await page.getByTestId('order-status').click();
  await expectResults(STATUS);
});

test('text selected before marking', async () => {
  await find();
  await drag('order-status', { x: 120, y: 2 });
  await panel.click('Mark the result');
  await expectResults(STATUS);
  await panel.waitForText('Result marked: Delivery status Delivered');
});

test('two marks in a row, a double click and the same value again', async () => {
  await find();
  await mark();
  await page.getByTestId('order-status').dblclick();
  await panel.waitForText('Mark another result');
  await mark('Mark another result');
  await page.getByTestId('order-expected').click();
  await expectResults(STATUS, 'dd Expected delivery: 2026-12-14');
  await mark('Mark another result');
  await page.getByTestId('order-expected').click();
  await panel.waitForText('Result marked: Expected delivery');
  await expectResults(STATUS, 'dd Expected delivery: 2026-12-14');
});

test('blank space and whole sections say why, and marking stays on', async () => {
  await find();
  await mark();
  await page.mouse.click(5, 700);
  await panel.waitForText('there is no text there');
  await page.getByLabel('Order details').click({ position: { x: 3, y: 2 } });
  await panel.waitForText('that is a whole section');
  expect(results(await browser.events())).toEqual([]);
  await page.getByTestId('order-status').click();
  await expectResults(STATUS);
});

test('a page that cannot be reached is reported', async () => {
  await find();
  await browser.worker.evaluate(() => {
    // biome-ignore lint/suspicious/noExplicitAny: stands in for a page whose script is gone
    const { tabs, scripting } = (globalThis as any).chrome;
    tabs.sendMessage = () => Promise.reject(new Error('gone'));
    scripting.executeScript = () => Promise.reject(new Error('gone'));
  });
  await panel.click('Mark the result');
  await panel.waitForText('can’t reach this page');
  expect(await panel.text()).not.toContain('Cancel marking');
});

test('text highlighted on the page can be marked from the panel', async () => {
  await find();
  await mark();
  await panel.click('Mark the highlighted text');
  await panel.waitForText('no text is highlighted');
  // Stands in for a page or another extension that keeps the click from the recorder.
  await page.evaluate(() => {
    const status = document.querySelector('[data-testid=order-status]');
    if (status) getSelection()?.selectAllChildren(status);
  });
  await panel.click('Mark the highlighted text');
  await panel.waitForText('Result marked: Delivery status Delivered');
  await expectResults(STATUS);
});

test('another tab says it is not recorded, and marking leads back', async () => {
  await find();
  const other = await browser.context.newPage();
  await other.goto(`${SITE}${PATH}`);
  await panel.waitForText('This is not the tab being recorded');
  await panel.click('Mark the result');
  await panel.waitForText('Cancel marking');
  await expect.poll(() => panel.text()).not.toContain('This is not the tab being recorded');
  await expect.poll(() => page.evaluate(() => document.visibilityState)).toBe('visible');
  await page.getByTestId('order-status').click();
  await expectResults(STATUS);
});

test('review leads back to the page, and the same recording goes on', async () => {
  await find();
  const before = await browser.events();
  await panel.click('Stop');
  await panel.waitForText('No result marked');
  await panel.fill('Task name', 'Look up an order');

  await panel.click('Mark the result');
  await panel.waitForText('Cancel marking');
  await page.getByTestId('order-status').click();
  await panel.waitForText('Result marked');
  const after = await browser.events();
  expect(after.slice(0, before.length)).toEqual(before);
  expect(after).toHaveLength(before.length + 1);

  await panel.click('Stop');
  await panel.waitForText('Check your steps');
  const review = await panel.text();
  expect(review).not.toContain('No result marked');
  expect(await panel.evaluate(`document.querySelector('input').value`)).toBe('Look up an order');
});

test('review says when the way back is gone', async () => {
  await find();
  await panel.click('Stop');
  await panel.waitForText('No result marked');
  await page.goto('about:blank');
  await panel.click('Mark the result');
  await panel.waitForText('on another page now');
  await browser.context.newPage();
  await page.close();
  await expect
    .poll(() =>
      browser.worker.evaluate(async () => {
        // biome-ignore lint/suspicious/noExplicitAny: extension API inside the service worker
        const stored = await (globalThis as any).chrome.storage.session.get('recording');
        return stored.recording.stoppedBy;
      }),
    )
    .toBe('tab-closed');
});
