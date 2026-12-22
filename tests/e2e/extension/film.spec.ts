import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from '@playwright/test';
import { launchWithExtension, type Panel } from './harness.js';

/**
 * Films the recorder part of the video (shots 3 to 5 in docs/submission/video.md): the website and
 * the real side panel, each as its own video, on one clock. The recorder is the development build,
 * so the recording really goes to the development Worker and shows up in the demo Jira site.
 * Run by hand, with a fresh code from Jira (Apps > Taughtly > Connect recorder > Get code):
 *
 * FILM=<folder> RECORDER=<built recorder folder> CODE=<code> \
 *   pnpm exec playwright test --project=extension film
 *
 * Writes 03-record.mp4, 03-record-panel.mp4 and clicks.json, for docs/submission/video.
 */
const folder = process.env.FILM ?? '';
const recorder = process.env.RECORDER ?? '';
const code = process.env.CODE ?? '';
test.skip(!folder || !recorder || !code, 'Set FILM, RECORDER and CODE to film the recorder');

const PORTAL = 'https://supplier-demo.devfunsho.me';
const PAGE = { width: 1440, height: 810 };
const PANEL = { width: 360, height: 810 };

interface Frame {
  file: string;
  time: number;
}

/** Keeps every frame Chrome paints, with its time, until stopped. */
async function film(
  send: (method: string, params?: object) => Promise<unknown>,
  on: (
    listener: (frame: { data: string; sessionId: number; metadata: { timestamp: number } }) => void,
  ) => void,
  name: string,
  size: { width: number; height: number },
) {
  const frames: Frame[] = [];
  mkdirSync(join(folder, name), { recursive: true });
  on(({ data, sessionId, metadata }) => {
    const file = join(folder, name, `${String(frames.length).padStart(5, '0')}.jpg`);
    writeFileSync(file, Buffer.from(data, 'base64'));
    frames.push({ file, time: metadata.timestamp });
    void send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  });
  await send('Page.startScreencast', {
    format: 'jpeg',
    quality: 94,
    maxWidth: size.width * 2,
    maxHeight: size.height * 2,
    everyNthFrame: 1,
  });
  return {
    frames,
    stop: () => send('Page.stopScreencast'),
  };
}

/**
 * A steady 30 frames a second from frames that came whenever something changed: each output frame
 * shows the newest frame painted by then. Both videos start at `start`, so they keep one clock.
 */
function encode(frames: Frame[], start: number, end: number, out: string) {
  const sequence = `${out}-frames`;
  rmSync(sequence, { recursive: true, force: true });
  mkdirSync(sequence);
  let shown = 0;
  for (let k = 0; k < Math.round((end - start) * 30); k++) {
    const time = start + k / 30;
    while (shown + 1 < frames.length && (frames[shown + 1]?.time ?? Infinity) <= time) shown++;
    const frame = frames[shown];
    if (frame) symlinkSync(frame.file, join(sequence, `${String(k).padStart(6, '0')}.jpg`));
  }
  writeFileSync(
    `${out}.json`,
    JSON.stringify({ start, end, times: frames.map((f) => f.time - start) }),
  );
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-y',
    '-framerate',
    '30',
    '-i',
    join(sequence, '%06d.jpg'),
    '-vf',
    'format=yuv420p',
    '-c:v',
    'libx264',
    '-crf',
    '14',
    '-preset',
    'medium',
    '-g',
    '30',
    out,
  ]);
}

test('films the recorder doing the task once', async () => {
  test.setTimeout(240_000);
  const browser = await launchWithExtension(
    recorder,
    [`${PORTAL}/*`],
    ['--force-device-scale-factor=2', '--window-size=1800,904'],
  );
  const page = await browser.context.newPage();
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto(`${PORTAL}/orders`);
  const panel: Panel = await browser.openPanel(page);
  await panel.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-color-scheme', value: 'light' }],
  });
  // Screencasts show the real window, so size the window until the page is exactly 16:9.
  const owner = browser.context.browser();
  if (!owner) throw new Error('The film needs a browser to resize its window.');
  const windows = await owner.newBrowserCDPSession();
  const target = await browser.context.newCDPSession(page);
  const { targetInfo } = (await target.send('Target.getTargetInfo')) as {
    targetInfo: { targetId: string };
  };
  const { windowId } = (await windows.send('Browser.getWindowForTarget', {
    targetId: targetInfo.targetId,
  })) as {
    windowId: number;
  };
  for (let attempt = 0; attempt < 4; attempt++) {
    const [width, height] = await page.evaluate(() => [innerWidth, innerHeight]);
    if (width === PAGE.width && height === PAGE.height) break;
    const { bounds } = (await windows.send('Browser.getWindowBounds', { windowId })) as {
      bounds: { width: number; height: number };
    };
    await windows.send('Browser.setWindowBounds', {
      windowId,
      bounds: {
        width: bounds.width + PAGE.width - width,
        height: bounds.height + PAGE.height - height,
      },
    });
    await page.waitForTimeout(300);
  }
  const sizes = {
    page: await page.evaluate(() => [innerWidth, innerHeight]),
    panel: await panel.evaluate<number[]>('[innerWidth, innerHeight]'),
  };
  console.log('Sizes', JSON.stringify(sizes));
  PANEL.width = sizes.panel[0] ?? PANEL.width;
  PANEL.height = sizes.panel[1] ?? PANEL.height;

  // Set up before filming: agree, and connect to the demo Jira site with its code.
  await panel.click('Agree and continue');
  // CODE=rehearse films everything but the sending, without touching Jira.
  const rehearse = code === 'rehearse';
  if (!rehearse) {
    await panel.click('Connect to Jira');
    await panel.fill('Code from Jira', code);
    await panel.click('Connect');
  }
  await panel.waitForText('Start recording');

  const cdp = await browser.context.newCDPSession(page);
  const pageFilm = await film(
    (method, params) => cdp.send(method as never, params as never),
    (listener) => cdp.on('Page.screencastFrame', listener as never),
    'page',
    PAGE,
  );
  const panelListeners: ((frame: never) => void)[] = [];
  // The panel is reached through the browser session, so its events come as messages.
  const panelFilm = await film(
    (method, params) => panel.send(method, params ?? {}),
    (listener) => panelListeners.push(listener as never),
    'panel',
    PANEL,
  );
  panel.onEvent('Page.screencastFrame', (params) => {
    for (const listener of panelListeners) listener(params as never);
  });

  const now = () => Date.now() / 1000;
  const start = now();
  const clicks: { at: number; x: number; y: number; panel?: boolean }[] = [];
  const hold = (seconds: number) => page.waitForTimeout(seconds * 1000);

  /** Clicks a panel button, remembering where it is for the pointer in the edit. */
  async function press(name: string) {
    const box = await panel.box(name);
    clicks.push({
      at: now() - start,
      x: (box.x / PANEL.width) * 100,
      y: (box.y / PANEL.height) * 100,
      panel: true,
    });
    await hold(0.15);
    await panel.click(name);
  }
  /** Clicks on the website. */
  async function click(target: ReturnType<typeof page.getByTestId>) {
    const box = await target.boundingBox();
    if (box) {
      const x = box.x + Math.min(box.width / 2, 60);
      const y = box.y + box.height / 2;
      clicks.push({ at: now() - start, x: (x / PAGE.width) * 100, y: (y / PAGE.height) * 100 });
      await page.mouse.move(x, y);
    }
    await hold(0.15);
    await target.click();
  }

  await hold(2);
  await press('Start recording');
  await panel.waitForText('Pause');
  await hold(1.5);
  await click(page.getByLabel('Order number'));
  await page.getByLabel('Order number').pressSequentially('PO-1001', { delay: 140 });
  await hold(0.8);
  await click(page.getByRole('button', { name: 'Find order' }));
  await page.waitForURL('**/orders?**');
  await panel.waitForText('Is the answer on the page?');
  await hold(2);
  await press('Mark the result');
  await panel.waitForText('Cancel marking');
  await hold(1);
  await click(page.getByTestId('order-id'));
  await panel.waitForText('Result marked');
  await hold(1.5);
  await press('Mark another result');
  await panel.waitForText('Cancel marking');
  await hold(1);
  await click(page.getByTestId('order-status'));
  await panel.waitForText('Delivered');
  await hold(2);
  await press('Stop');
  await panel.waitForText('Check your steps');
  await hold(1.5);
  const field = await panel.fieldBox('Task name');
  clicks.push({
    at: now() - start,
    x: (field.x / PANEL.width) * 100,
    y: (field.y / PANEL.height) * 100,
    panel: true,
  });
  await panel.type('Task name', 'Look up a supplier order', 0.06);
  await panel.evaluate('document.activeElement.blur()');
  await hold(1.5);
  if (!rehearse) {
    await press('Send to Taughtly');
    await panel.waitForText('Sent to Taughtly');
  }
  await hold(3);
  const end = now();

  await pageFilm.stop();
  await panelFilm.stop();
  encode(pageFilm.frames, start, end, join(folder, '03-record.mp4'));
  encode(panelFilm.frames, start, end, join(folder, '03-record-panel.mp4'));
  writeFileSync(join(folder, 'clicks.json'), JSON.stringify(clicks, null, 2));
  await browser.close();
});
