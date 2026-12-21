/**
 * Puts the screens from tests/e2e/extension/gallery.spec.ts on 3:2 pictures for Devpost.
 * Run from the repository root: node docs/submission/pictures/build.ts <folder with the screens>
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const [folder = ''] = process.argv.slice(2);
const here = import.meta.dirname;
const data = (path: string, type: string) =>
  `data:${type};base64,${readFileSync(path).toString('base64')}`;
const screen = (name: string) => data(join(folder, `${name}.png`), 'image/png');

const ui = createRequire(join(here, '../../../packages/shared-ui/package.json'));
const face = (family: string, name: string) =>
  `@font-face { font-family: "${family}"; font-weight: 200 900; src: url(${data(
    join(
      ui.resolve(`@fontsource-variable/${name}/wght.css`),
      `../files/${name}-latin-wght-normal.woff2`,
    ),
    'font/woff2',
  )}) }`;

const css = `
${face('Display', 'schibsted-grotesk')} ${face('Text', 'atkinson-hyperlegible-next')}
* { margin: 0; box-sizing: border-box }
body { width: 1200px; height: 800px; overflow: hidden; background: #f7f7f7; color: #0a0a0a; font: 20px/1.35 Text }
h1 { font: 500 44px/1.06 Display; letter-spacing: -0.035em }
header { height: 128px; padding: 0 60px; display: flex; align-items: center; justify-content: space-between; gap: 40px }
header p { color: #5c5c5c; text-align: right; max-width: 430px; text-wrap: balance }
.window { margin: 0 60px; width: 1080px; height: 760px; overflow: hidden; border: 1px solid #e0e0e0; border-bottom: 0;
  border-radius: 12px 12px 0 0; background: #fff; display: flex; gap: 1px;
  box-shadow: 0 1px 2px rgb(0 0 0 / .05), 0 48px 80px -32px rgb(0 0 0 / .2) }
.window img { display: block; flex: none; align-self: flex-start }
.close { width: 1440px; height: auto; margin-left: -180px }
.pair { width: 976px; height: 650px; margin: 0 112px; border-bottom: 1px solid #e0e0e0; border-radius: 12px }
.pair img { height: 650px }
.pair-title { padding: 0 112px; height: 118px }
.drawing { display: block; width: 1080px; margin: 14px 60px 0 }
.cover { background: #000; color: #fafafa; position: relative }
.cover svg { position: absolute; left: 64px; top: 64px; width: 74px; fill: currentColor }
.cover h1 { position: absolute; left: 64px; top: 236px; width: 660px; font-size: 96px }
.cover span { display: block }
.cover p { position: absolute; left: 64px; top: 676px; font-size: 32px; color: #a1a1a1 }
.cover .panel { position: absolute; left: 742px; top: 64px; width: 399px; height: 760px; overflow: hidden; border-radius: 12px; background: #f7f7f7 }
.cover img { width: 399px; margin-top: -2px }
`;
const heading = (title: string, note: string, more = '') =>
  `<header class="${more}"><h1>${title}</h1><p>${note}</p></header>`;
/** The website and the recorder as they sit side by side in Chrome. */
const both = (name: string) =>
  `<div class="window pair"><img src="${screen(`${name}-page`)}"><img src="${screen(`${name}-panel`)}"></div>`;
const close = (name: string) =>
  `<div class="window"><img class="close" src="${screen(name)}"></div>`;

const pictures: Record<string, string> = {
  thumbnail: `<div class="cover" style="width:1200px;height:800px">
    <svg viewBox="0 0 54 55"><rect width="54" height="15" rx="3"/><rect x="19.5" y="15" width="15" height="17"/><circle cx="27" cy="44" r="10.5"/></svg>
    <h1><span>Do a task once.</span><span>Then just</span><span>ask for it.</span></h1><p>Taughtly, for Jira and Rovo</p>
    <div class="panel"><img src="${screen('mark-panel')}"></div></div>`,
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
      'The order number is now an input. The Taughtly page, shown outside Jira.',
    ) + close('draft'),
  '4-test':
    heading(
      'Test it with another order',
      'You enter the answer you expect. The Taughtly page, shown outside Jira.',
    ) + close('test'),
  '5-ask':
    heading(
      'Ask for it in Rovo',
      'A drawing of a real run on 21 December 2026. Not a screenshot.',
    ) + `<img class="drawing" src="${screen('ask')}">`,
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
