import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const css = readFileSync(new URL('./brand.css', import.meta.url), 'utf8');
const [light = '', dark = ''] = css.split('@media (prefers-color-scheme: dark)', 2);

function colour(theme: string, name: string): number {
  const [, hex] = new RegExp(`--tl-${name}: #([0-9a-f]{6})`).exec(theme) ?? [];
  if (!hex) throw new Error(`No --tl-${name}`);
  const [r = 0, g = 0, b = 0] = [0, 2, 4].map((at) => {
    const part = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(theme: string, one: string, other: string): number {
  const [low = 0, high = 0] = [colour(theme, one), colour(theme, other)].sort((a, b) => a - b);
  return (high + 0.05) / (low + 0.05);
}

/** Text needs 4.5 to 1, and the edge of a field or the focus ring 3 to 1 (WCAG 2.2 AA). */
const PAIRS: [text: string, on: string, atLeast: number][] = [
  ...['sunken', 'canvas', 'surface', 'raised', 'wash'].flatMap((on): [string, string, number][] => [
    ['ink', on, 7],
    ['ink-mid', on, 7],
    ['ink-soft', on, 4.5],
    ['problem', on, 4.5],
    ['accent', on, 3],
    ['focus', on, 3],
  ]),
  ['ink-faint', 'canvas', 4.5],
  ['ink-faint', 'surface', 4.5],
  ['on-ink', 'ink', 7],
  ['on-accent', 'accent', 4.5],
  ['on-record', 'record', 4.5],
  ['on-problem', 'problem', 4.5],
  ['line-strong', 'surface', 3],
];

test.each([
  ['light', light],
  ['dark', dark],
])('%s colours are readable', (_name, theme) => {
  const tooLow = PAIRS.filter(([text, on, atLeast]) => contrast(theme, text, on) < atLeast).map(
    ([text, on, atLeast]) =>
      `${text} on ${on}: ${contrast(theme, text, on).toFixed(2)} < ${atLeast}`,
  );
  expect(tooLow).toEqual([]);
});

test('a flipped part of a page uses the values of the two themes', () => {
  const pairs = [...css.matchAll(/--tl-([\w-]+): light-dark\((#\w{6}), (#\w{6})\)/g)];
  expect(pairs.length).toBeGreaterThan(0);
  for (const [, name, ...values] of pairs) {
    expect([light, dark].map((theme) => theme.match(`--tl-${name}: (#\\w{6})`)?.[1])).toEqual(
      values,
    );
  }
});

test('nothing is pure black or white', () => {
  expect(css).not.toMatch(/#(0{3}|f{3}|0{6}|f{6})\b/i);
});
