/**
 * Puts the screens from tests/e2e/extension/gallery.spec.ts on 3:2 pictures for Devpost.
 * Run from the repository root: node docs/submission/pictures/build.ts <folder with the screens>
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { brandCss, checkNames } from '../brand.ts';

const [folder = ''] = process.argv.slice(2);
const here = import.meta.dirname;
const data = (path: string, type: string) =>
  `data:${type};base64,${readFileSync(path).toString('base64')}`;
const screen = (name: string) => data(join(folder, `${name}.png`), 'image/png');

const css = `
${brandCss(({ file }) => data(file, 'font/woff2'))}
* { margin: 0; box-sizing: border-box }
body { width: 1200px; height: 800px; overflow: hidden; background: var(--tl-canvas); color: var(--tl-ink); font: 20px/1.35 var(--font-sans) }
h1 { font: 500 44px/1.06 var(--font-display); letter-spacing: -0.035em }
header { height: 128px; padding: 0 60px; display: flex; align-items: center; justify-content: space-between; gap: 40px }
header p { color: var(--tl-ink-soft); text-align: right; max-width: 430px; text-wrap: balance }
.window { margin: 0 60px; width: 1080px; height: 760px; overflow: hidden;
  border-radius: var(--radius-card) var(--radius-card) 0 0; background: var(--tl-surface); display: flex; gap: 1px;
  box-shadow: inset 0 1px 0 var(--tl-edge), 0 0 0 1px var(--tl-rim), 0 1px 2px var(--tl-shade), 0 6px 12px -4px var(--tl-shade), 0 24px 40px -16px var(--tl-shade) }
.window img { display: block; flex: none; align-self: flex-start }
.close { width: 1440px; height: auto; margin-left: -180px }
.close.right { margin-left: -360px }
.close.low { margin-top: -138px }
.pair { width: 976px; height: 650px; margin: 0 112px; border-radius: var(--radius-card) }
.pair img { height: 650px }
.pair-title { padding: 0 112px; height: 118px }
.cover { background: var(--tl-canvas); color: var(--tl-ink); position: relative }
.cover svg { position: absolute; left: 64px; top: 64px; width: 74px; fill: currentColor }
.cover h1 { position: absolute; left: 64px; top: 236px; width: 660px; font-size: 90px }
.cover span { display: block }
.cover p { position: absolute; left: 64px; top: 676px; font-size: 32px; color: var(--tl-ink-soft) }
.cover img { position: absolute; left: 740px; top: 64px; width: 400px; border-radius: var(--radius-card) }
`;
checkNames(css);
const heading = (title: string, note: string, more = '') =>
  `<header class="${more}"><h1>${title}</h1><p>${note}</p></header>`;
/** The website and the recorder as they sit side by side in Chrome. */
const both = (name: string) =>
  `<div class="window pair"><img src="${screen(`${name}-page`)}"><img src="${screen(`${name}-panel`)}"></div>`;
/** A still from the video's Jira recordings, with the owner's name and picture already covered. */
const close = (name: string, side = '') =>
  `<div class="window"><img class="close ${side}" src="${screen(name)}"></div>`;

const pictures: Record<string, string> = {
  thumbnail: `<div class="cover dark" style="width:1200px;height:800px">
    <svg viewBox="0 0 54 55"><rect width="54" height="15" rx="3"/><rect x="19.5" y="15" width="15" height="17"/><circle cx="27" cy="44" r="10.5"/></svg>
    <h1><span>Do a task once.</span><span>Then just</span><span>ask for it.</span></h1><p>Taughtly, for Jira and Rovo</p>
    <img src="${screen('marked-panel')}"></div>`,
  '1-record':
    heading(
      'Record the task once',
      'The recorder on our practice site. The orders are made up.',
      'pair-title',
    ) + both('record'),
  '2-mark':
    heading('Mark the answer', 'It becomes the result of the skill.', 'pair-title') + both('mark'),
  '3-check':
    heading(
      'Check the draft',
      'The order number is now an input. Filmed in Jira on 22 December 2026.',
    ) + close('check-real'),
  '4-test':
    heading('Test it with another order', 'A real test run in Jira on 22 December 2026.') +
    close('test-real', 'low'),
  '5-ask':
    heading('Ask for it in Rovo', 'A real run in Jira on 22 December 2026. Names are covered.') +
    close('ask-real', 'right'),
};

const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 1200, height: 800 },
  deviceScaleFactor: 2,
});
for (const [name, html] of Object.entries(pictures)) {
  await page.setContent(`<style>${css}</style>${html}`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(here, `${name}.png`) });
}
await browser.close();
