import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  type BrowserContext,
  type CDPSession,
  chromium,
  type Page,
  type Worker,
} from '@playwright/test';
import type { CaptureEvent } from '@taughtly/contracts';

const EXTENSION = join(import.meta.dirname, '../../../apps/browser-extension');

export function buildExtension(apiUrl: string): string {
  execFileSync('pnpm', ['exec', 'wxt', 'build', '--mode', 'testing'], {
    cwd: EXTENSION,
    env: { ...process.env, WXT_API_URL: apiUrl },
    stdio: 'pipe',
  });
  return join(EXTENSION, '.output/chrome-mv3-testing');
}

/**
 * A browser with the extension installed. The toolbar click and the side panel are the real ones,
 * driven through Chrome's debugging protocol. Chrome's own permission prompt cannot be pressed by a
 * test, so the site is allowed beforehand on chrome://extensions, the same grant a person can make.
 */
export async function launchWithExtension(
  path: string,
  allow: readonly string[],
  args: readonly string[] = [],
) {
  const profile = mkdtempSync(join(tmpdir(), 'taughtly-e2e-'));
  const executablePath = process.env.E2E_CHROME;
  const context = await chromium.launchPersistentContext(profile, {
    ...(executablePath ? { executablePath } : { channel: 'chromium' }),
    headless: process.env.E2E_HEADED !== '1',
    viewport: null,
    ignoreDefaultArgs: ['--disable-extensions'],
    args: ['--enable-unsafe-extension-debugging', '--window-size=1280,860', ...args],
  });
  const browser = context.browser();
  if (!browser) throw new Error('No browser');
  const cdp = await browser.newBrowserCDPSession();
  const { id } = await cdp.send('Extensions.loadUnpacked', { path });

  const settings = await context.newPage();
  await settings.goto('chrome://extensions');
  for (const pattern of allow) {
    await settings.evaluate(
      ([extension, host]) =>
        // biome-ignore lint/suspicious/noExplicitAny: private API of the chrome://extensions page
        (globalThis as any).chrome.developerPrivate.addHostPermission(extension, host),
      [id, pattern] as const,
    );
  }
  await settings.close();

  const worker =
    context.serviceWorkers().find((candidate) => candidate.url().includes(id)) ??
    (await context.waitForEvent('serviceworker'));

  // A click before the background script has started is lost.
  const ready = () =>
    // biome-ignore lint/suspicious/noExplicitAny: extension API inside the service worker
    worker.evaluate(() => (globalThis as any).chrome?.action?.onClicked.hasListeners());
  await until(ready, 'the background script to start');

  return {
    context,
    id,
    worker,
    clickToolbarIcon: (page: Page) => clickToolbarIcon(cdp, id, page),
    openPanel: async (page: Page) => {
      await clickToolbarIcon(cdp, id, page);
      return connectPanel(cdp, id);
    },
    events: () => recordedEvents(worker),
    async close() {
      await context.close();
      rmSync(profile, { recursive: true, force: true });
    },
  };
}

export type ExtensionBrowser = Awaited<ReturnType<typeof launchWithExtension>>;

async function targets(cdp: CDPSession) {
  return (await cdp.send('Target.getTargets', { filter: [{}] })).targetInfos;
}

async function clickToolbarIcon(cdp: CDPSession, id: string, page: Page): Promise<void> {
  await page.bringToFront();
  const tab = (await targets(cdp)).find(({ type, url }) => type === 'tab' && url === page.url());
  if (!tab) throw new Error(`No tab for ${page.url()}`);
  await cdp.send('Extensions.triggerAction', { id, targetId: tab.targetId });
}

export async function recordedEvents(worker: Worker): Promise<CaptureEvent[]> {
  return worker.evaluate(async () => {
    // biome-ignore lint/suspicious/noExplicitAny: extension API inside the service worker
    const stored = await (globalThis as any).chrome.storage.session.get('recording');
    return stored.recording?.events ?? [];
  });
}

/** The side panel is not a Playwright page, so talk to it over the debugging protocol. */
async function connectPanel(cdp: CDPSession, id: string) {
  const find = async () =>
    (await targets(cdp)).find(
      ({ type, url }) => type === 'page' && url.startsWith(`chrome-extension://${id}/sidepanel`),
    );
  const target = await until(find, 'the side panel to open');
  const { sessionId } = await cdp.send('Target.attachToTarget', {
    targetId: target.targetId,
    flatten: false,
  });
  let last = 0;
  const waiting = new Map<
    number,
    (message: { result?: unknown; error?: { message: string } }) => void
  >();
  const listeners = new Map<string, ((params: unknown) => void)[]>();
  cdp.on('Target.receivedMessageFromTarget', (event) => {
    if (event.sessionId !== sessionId) return;
    const message = JSON.parse(event.message);
    if (message.method)
      for (const listener of listeners.get(message.method) ?? []) listener(message.params);
    waiting.get(message.id)?.(message);
    waiting.delete(message.id);
  });
  const send = <T>(method: string, params: object = {}) =>
    new Promise<T>((resolve, reject) => {
      const messageId = ++last;
      waiting.set(messageId, ({ result, error }) =>
        error ? reject(new Error(error.message)) : resolve(result as T),
      );
      cdp
        .send('Target.sendMessageToTarget', {
          sessionId,
          message: JSON.stringify({ id: messageId, method, params }),
        })
        .catch(reject);
    });
  const evaluate = async <T>(expression: string): Promise<T> => {
    const reply = await send<{ result: { value: T }; exceptionDetails?: object }>(
      'Runtime.evaluate',
      {
        expression,
        userGesture: true,
        awaitPromise: true,
        returnByValue: true,
      },
    );
    if (reply.exceptionDetails) throw new Error(JSON.stringify(reply.exceptionDetails));
    return reply.result.value;
  };
  const text = () => evaluate<string>("document.body?.innerText ?? ''");
  const button = (name: string) =>
    `[...document.querySelectorAll('button')].find((b) => !b.disabled && ((b.getAttribute('aria-label') ?? '').startsWith(${JSON.stringify(name)}) || b.textContent.trim() === ${JSON.stringify(name)}))`;

  const explain = async (error: Error) => {
    throw new Error(`${error.message}. The panel shows:\n${await text()}`);
  };

  const field = (label: string) =>
    `[...document.querySelectorAll('label')].find((l) => l.textContent.startsWith(${JSON.stringify(label)}))?.control`;
  /** The middle of an element, in the panel's own pixels. */
  const middle = (element: string) =>
    evaluate<{ x: number; y: number }>(
      `(() => { const r = ${element}.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`,
    );

  return {
    text,
    evaluate,
    send,
    onEvent(method: string, listener: (params: unknown) => void) {
      listeners.set(method, [...(listeners.get(method) ?? []), listener]);
    },
    async box(name: string) {
      await until(
        () => evaluate<boolean>(`Boolean(${button(name)})`),
        `the “${name}” button`,
      ).catch(explain);
      return middle(button(name));
    },
    fieldBox: (label: string) => middle(field(label)),
    /** Types like a person, one letter at a time. */
    async type(label: string, value: string, seconds: number) {
      await until(() => evaluate<boolean>(`Boolean(${field(label)})`), `the “${label}” field`);
      await evaluate(`${field(label)}.focus(), ${field(label)}.select()`);
      for (const letter of value) {
        await send('Input.insertText', { text: letter });
        await new Promise((resolve) => setTimeout(resolve, seconds * 1000));
      }
    },
    waitForText: (expected: string) =>
      until(async () => (await text()).includes(expected), `“${expected}”`).catch(explain),
    async click(name: string) {
      const present = () => evaluate<boolean>(`Boolean(${button(name)})`);
      await until(present, `the “${name}” button`).catch(explain);
      await evaluate(`${button(name)}.click()`);
    },
    async fill(label: string, value: string) {
      const field = `[...document.querySelectorAll('label')].find((l) => l.textContent.startsWith(${JSON.stringify(label)}))?.control`;
      await until(() => evaluate<boolean>(`Boolean(${field})`), `the “${label}” field`);
      await evaluate(`${field}.focus(), ${field}.select()`);
      await send('Input.insertText', { text: value });
    },
    async screenshot(): Promise<Buffer> {
      const { data } = await send<{ data: string }>('Page.captureScreenshot', { format: 'png' });
      return Buffer.from(data, 'base64');
    },
  };
}

export type Panel = Awaited<ReturnType<typeof connectPanel>>;

export async function until<T>(
  check: () => Promise<T | undefined | null | false>,
  what: string,
): Promise<T> {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    const value = await check();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`Timed out waiting for ${what}`);
}

export async function agreeAndStart(browser: ExtensionBrowser, page: Page): Promise<Panel> {
  const panel = await browser.openPanel(page);
  await panel.click('Agree and continue');
  await panel.click('Start recording');
  await panel.waitForText('Pause');
  return panel;
}

export type { BrowserContext };
