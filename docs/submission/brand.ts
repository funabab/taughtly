/**
 * Reads our colours, type and corners from the shared look, so the cards and pictures follow it.
 * Run the two build.ts files again after brand.css changes.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const path = join(import.meta.dirname, '../../packages/shared-ui/src/brand.css');
const source = readFileSync(path, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const resolve = createRequire(path).resolve;

function block(css: string, start: RegExp): string {
  const found = css.match(new RegExp(`${start.source}\\s*\\{([^}]*)\\}`))?.[1];
  if (!found) throw new Error(`${path} has no block that matches ${start}`);
  return found;
}
const [light = '', dark = ''] = source.split(/@media \(prefers-color-scheme: dark\)/);

export const fonts = [
  ...source.matchAll(/@import "(@fontsource-variable\/([^/]+)\/wght\.css)"/g),
].map(([, css = '', name = '']) => {
  const rules = readFileSync(resolve(css), 'utf8');
  return {
    name,
    family: rules.match(/font-family: '([^']+)'/)?.[1],
    weight: rules.match(/font-weight: ([\d ]+)/)?.[1],
    file: join(resolve(css), `../files/${name}-latin-wght-normal.woff2`),
  };
});

/** The light theme for the page, and the dark theme for anything with the class "dark". */
export function brandCss(fontUrl: (font: (typeof fonts)[number]) => string): string {
  const faces = fonts.map(
    (font) =>
      `@font-face { font-family: "${font.family}"; font-weight: ${font.weight}; src: url(${fontUrl(font)}) }`,
  );
  return `${faces.join('\n')}
:root {${block(source, /@theme/)}${block(light, /:root/)}}
.dark {${block(dark, /:root/)}}`;
}

/** Stops the build when a colour or font was renamed, instead of drawing it wrong. */
export function checkNames(css: string): void {
  const known = new Set(css.match(/--[\w-]+(?=\s*:)/g));
  const unknown = [...css.matchAll(/var\((--[\w-]+)/g)].flatMap(([, name = '']) =>
    known.has(name) ? [] : name,
  );
  if (unknown.length) throw new Error(`Not in brand.css: ${[...new Set(unknown)].join(', ')}`);
}
