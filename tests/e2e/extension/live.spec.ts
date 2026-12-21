import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { type CaptureRecording, PAIRING_CODE_ALPHABET } from '@taughtly/contracts';
import { compileRecording } from '../../../packages/skill-compiler/src/index.js';
import { launchWithExtension } from './harness.js';

/**
 * The release zip against the deployed development worker and practice portal, both on the public
 * internet. Run by hand: LIVE_ZIP=<zip> pnpm exec playwright test --project=extension live.spec
 *
 * One step is a stand-in: the pairing code is written to the development database here, where
 * normally Jira asks for it.
 */
const ZIP = process.env.LIVE_ZIP;
const PORTAL = 'https://taughtly-dev-portal.cskwasu2019.workers.dev';
const DATABASE = 'taughtly-capture-dev';
const WORKER = join(import.meta.dirname, '../../../apps/worker');

test.skip(!ZIP, 'Set LIVE_ZIP to run against the deployed development services');

function sql<T>(command: string): T[] {
  const output = execFileSync(
    'pnpm',
    [
      'exec',
      'wrangler',
      'd1',
      'execute',
      DATABASE,
      '--env',
      'dev',
      '--remote',
      '--json',
      '--command',
      command,
    ],
    { cwd: WORKER, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  );
  return JSON.parse(output.slice(output.indexOf('[')))[0].results;
}

test('the release zip records two tasks and sends them to the deployed worker', async () => {
  test.setTimeout(120_000);
  const extension = mkdtempSync(join(tmpdir(), 'taughtly-zip-'));
  execFileSync('unzip', ['-q', ZIP as string, '-d', extension]);

  const installation = `live-test-${randomUUID()}`;
  const code = Array.from(
    { length: 8 },
    () => PAIRING_CODE_ALPHABET[Math.floor(Math.random() * PAIRING_CODE_ALPHABET.length)],
  ).join('');
  const hash = createHash('sha256').update(code).digest('hex');
  const now = Date.now();
  sql(
    `INSERT INTO pairings (id, installation_id, account_id, site, code_hash, code_expires_at, created_at)
     VALUES ('${randomUUID()}', '${installation}', 'live-test', 'live-test.example', '${hash}', ${now + 300_000}, ${now})`,
  );

  const browser = await launchWithExtension(extension, [`${PORTAL}/*`]);
  try {
    const page = await browser.context.newPage();
    await page.goto(`${PORTAL}/orders`);
    const panel = await browser.openPanel(page);
    await panel.click('Agree and continue');
    await panel.click('Connect to Jira');
    await panel.fill('Code from Jira', code);
    await panel.click('Connect');
    await panel.waitForText('live-test.example');

    await panel.click('Start recording');
    await panel.waitForText('Pause');
    await page.getByLabel('Order number').pressSequentially('PO-1001');
    await page.getByRole('button', { name: 'Find order' }).click();
    await page.waitForURL('**/orders?**');
    await expect.poll(async () => (await browser.events()).at(-1)?.type).toBe('navigate');
    await panel.click('Mark the result');
    await panel.waitForText('Cancel marking');
    await page.locator('dd').nth(1).click();
    await expect.poll(async () => (await browser.events()).at(-1)?.type).toBe('result');
    await panel.click('Stop');
    await panel.fill('Task name', 'Look up an order');
    await panel.click('Send to Taughtly');
    await panel.waitForText('Sent to Taughtly');

    await panel.click('Record another task');
    await page.goto(`${PORTAL}/reports`);
    await browser.clickToolbarIcon(page);
    await panel.click('Start recording');
    await panel.waitForText('Pause');
    await page.locator('select').nth(1).pressSequentially('Del');
    await page.getByRole('main').getByRole('button').nth(1).click();
    await page.waitForURL('**/reports?**');
    await expect.poll(async () => (await browser.events()).at(-1)?.type).toBe('navigate');
    await panel.click('Mark the result');
    await panel.waitForText('Cancel marking');
    await page.locator('dd').first().click();
    await expect.poll(async () => (await browser.events()).at(-1)?.type).toBe('result');
    await panel.click('Stop');
    await panel.fill('Task name', 'Read a report');
    await panel.click('Send to Taughtly');
    await panel.waitForText('Sent to Taughtly');

    const stored = sql<{ recording: string }>(
      `SELECT recording FROM captures WHERE installation_id = '${installation}' ORDER BY created_at`,
    ).map(({ recording }) => JSON.parse(recording) as CaptureRecording);
    expect(stored.map(({ title }) => title)).toEqual(['Look up an order', 'Read a report']);
    // Two reports have the same controls, so the section name is what tells them apart.
    expect(
      stored[1]?.events.map((event) => [event.type, 'target' in event && event.target.within]),
    ).toEqual([
      ['navigate', false],
      ['select', 'Return report'],
      ['click', 'Return report'],
      ['navigate', false],
      ['result', undefined],
    ]);
    for (const recording of stored) {
      expect(recording.origins).toEqual([PORTAL]);
      writeFileSync(
        test.info().outputPath(`${recording.recordingId}.json`),
        JSON.stringify(recording, null, 2),
      );
      const compiled = compileRecording(recording);
      console.log(
        recording.title,
        compiled.status,
        compiled.questions.map(({ kind }) => kind),
      );
      expect(compiled.questions.map(({ kind }) => kind)).not.toContain('malformed_recording');
    }
  } finally {
    await browser.close();
    sql(`DELETE FROM captures WHERE installation_id = '${installation}'`);
    sql(`DELETE FROM pairings WHERE installation_id = '${installation}'`);
  }
});
