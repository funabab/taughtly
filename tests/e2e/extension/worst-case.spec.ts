import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import type { CaptureEvent } from '@taughtly/contracts';
import type { Recording } from '../../../apps/browser-extension/src/lib/recording.js';
import { agreeAndStart, buildExtension, launchWithExtension } from './harness.js';
import { startShop } from './shop.js';

const SITE = 'https://procurement-supplier-portal.eu-central-1.northwind-industries.example';

const RESULT_ID = crypto.randomUUID();

/** Long but believable data, up to the limits in the capture contract. */
function worstCase(status: Recording['status']): Recording {
  const page = {
    origin: SITE,
    path: '/zamowienia/dostawcy/przetwarzanie-zwrotow-i-reklamacji/2026/A-1042?status&region&sort&page',
  };
  const target = { tag: 'button', role: 'button' };
  const text = (value: string) => ({ state: 'text' as const, text: value });
  const steps: Record<string, unknown>[] = [
    { type: 'navigate' },
    { type: 'click', target: { tag: 'div' } },
    {
      type: 'input',
      target: {
        ...target,
        name: 'Begründung für die Überschreitung der Genehmigungsgrenze (Pflichtfeld bei Beträgen über 10.000 €)',
        within: 'Rechnungsempfängerinformationen und abweichende Lieferanschrift',
      },
      value: text(
        'Lieferung an [email] und [phone], Ansprechpartnerin Aleksandra Wiśniewska-Kowalczyk. '.repeat(
          5,
        ),
      ),
      note: 'Only when the order was split across warehouses. '.repeat(10),
    },
    { type: 'input', target: { tag: 'input', name: 'Q' }, value: text('') },
    { type: 'input', target: { tag: 'input', name: 'رقم الطلب' }, value: text('طلب ١٠٤٢') },
    { type: 'gap', reason: 'embedded-frame' },
    {
      type: 'input',
      target: { tag: 'input', name: 'PIN' },
      value: { state: 'hidden', reason: 'one-time-code' },
    },
    { type: 'select', target: { tag: 'select', name: '配送状況' }, value: text('📦 配送中') },
    {
      type: 'click',
      target: {
        ...target,
        name: `${'x'.repeat(4)}_internal_reference_number_for_accounts_payable_reconciliation`,
      },
    },
    ...Array.from({ length: 480 }, (_, index) => ({
      type: 'click',
      target: { ...target, name: `Row ${index}` },
    })),
    {
      id: RESULT_ID,
      type: 'result',
      target: { tag: 'td', name: 'Total' },
      value: text('−1.284.000,00 €'),
    },
  ];
  return {
    id: crypto.randomUUID(),
    status,
    tabId: 1,
    origins: [SITE],
    hold: null,
    page,
    startedAt: 0,
    endedAt: 1,
    events: steps.map(
      (step, atMs) => ({ id: crypto.randomUUID(), atMs, page, ...step }) as CaptureEvent,
    ),
    picking: false,
    mark: status === 'recording' ? { saved: true, id: RESULT_ID } : null,
    stoppedBy: 'limit',
    title: 'Rechnungsempfängerinformationen für Donaudampfschifffahrtsgesellschaft prüfen',
    goal: 'The credit note total, including currency. '.repeat(20),
    sent: {
      captureId: crypto.randomUUID(),
      recordingId: crypto.randomUUID(),
      title: 'Rechnungsempfängerinformationen für Donaudampfschifffahrtsgesellschaft prüfen',
      origins: [SITE],
      eventCount: 1,
      createdAt: '2026-12-21T00:00:00.000Z',
      expiresAt: '2026-12-28T00:00:00.000Z',
    },
  };
}

test('the panel holds long, foreign and missing text without scrolling sideways', async () => {
  const server = await startShop(4811);
  const browser = await launchWithExtension(buildExtension('http://localhost:4812'), [
    'http://localhost:4811/*',
  ]);
  try {
    const page = await browser.context.newPage();
    await page.goto('http://localhost:4811/orders');
    const panel = await agreeAndStart(browser, page);
    await panel.send('Emulation.setDeviceMetricsOverride', {
      width: 320,
      height: 760,
      deviceScaleFactor: 2,
      mobile: false,
    });
    // Chrome gives extension pages its own font, which once hid ours.
    expect(await panel.evaluate('getComputedStyle(document.body).fontFamily')).toContain(
      'Atkinson',
    );
    await panel.evaluate(
      `chrome.storage.local.set({ connection: ${JSON.stringify({ token: 'x', pairingId: 'x', site: 'northwind-industries-holdings-procurement.atlassian.net', expiresAt: '2099-01-01T00:00:00.000Z' })} })`,
    );
    for (const status of ['recording', 'paused', 'review', 'sent'] as const) {
      await panel.evaluate(
        `chrome.storage.session.set({ recording: ${JSON.stringify(worstCase(status))} })`,
      );
      await page.waitForTimeout(400);
      if (process.env.SHOTS) {
        writeFileSync(join(process.env.SHOTS, `worst-${status}.png`), await panel.screenshot());
        if (status === 'recording' || status === 'review') {
          await panel.evaluate(
            `document.querySelector('main').scrollTop = ${status === 'review' ? 330 : 0}`,
          );
          await page.waitForTimeout(100);
          writeFileSync(
            join(process.env.SHOTS, `worst-${status}-steps.png`),
            await panel.screenshot(),
          );
        }
      }
      const wide = await panel.evaluate<string[]>(
        `[...document.querySelectorAll('html, body, main, header, footer')]
           .filter((element) => element.scrollWidth > element.clientWidth).map((element) => element.localName)`,
      );
      expect(wide, status).toEqual([]);
      if (status === 'recording' || status === 'paused') {
        const cut = await panel.evaluate<number>(
          `(() => {
            const top = document.querySelector('main').getBoundingClientRect().top;
            return [...document.querySelectorAll('main li')].filter((step) => {
              const box = step.getBoundingClientRect();
              return box.top < top - 1 && box.bottom > top + 1;
            }).map((step) => step.getBoundingClientRect().top - top)[0] ?? 0;
          })()`,
        );
        expect(cut, `steps cut by the heading while ${status}`).toBe(0);
      }
    }
  } finally {
    await browser.close();
    server.close();
  }
});
