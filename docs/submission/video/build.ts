/**
 * Builds index.html and captions.srt from shots.json. Shots without a recording become labelled
 * placeholders, so the video can always be rendered. See README.md.
 */
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

interface Part {
  /** Second in the recording where this part starts and ends. The last part fills the shot. */
  from: number;
  to?: number;
  /** Words shown when this part starts, such as "Waiting time cut". */
  note?: string;
}
/** Seconds are counted from the start of the shot. Places are percentages of the screen. */
interface Area {
  from?: number;
  to?: number;
  x: number;
  y: number;
}
interface Shot {
  title: string;
  seconds: number;
  say: string;
  card?: string;
  footage?: string;
  chapter?: string;
  parts?: Part[];
  masks?: (Area & { w: number; h: number })[];
  zooms?: (Area & { scale: number })[];
}

const here = import.meta.dirname;
const at = (...path: string[]) => join(here, ...path);
const shots: Shot[] = JSON.parse(readFileSync(at('shots.json'), 'utf8'));
const chapters = [...new Set(shots.flatMap(({ chapter }) => chapter ?? []))];
const problems: string[] = [];

for (const folder of ['fonts', 'footage', 'voice'])
  mkdirSync(at('assets', folder), { recursive: true });
const font = createRequire(join(here, '../../../packages/shared-ui/package.json'));
for (const [name, file] of [
  ['schibsted-grotesk', 'schibsted'],
  ['atkinson-hyperlegible-next', 'atkinson'],
  ['atkinson-hyperlegible-mono', 'mono'],
]) {
  const css = font.resolve(`@fontsource-variable/${name}/wght.css`);
  copyFileSync(
    join(css, `../files/${name}-latin-wght-normal.woff2`),
    at('assets/fonts', `${file}.woff2`),
  );
}

/** Finds a file by its name without the extension, so any format works. */
function find(folder: string, name: string): string | undefined {
  const file = readdirSync(at('assets', folder)).find((f) => f.replace(/\.[^.]+$/, '') === name);
  return file && `assets/${folder}/${file}`;
}
const lengthOf = (file: string) =>
  Number(
    execFileSync(
      'ffprobe',
      ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', at(file)],
      {
        encoding: 'utf8',
      },
    ),
  );
const n = (value: number) => Number(value.toFixed(3));
const clip = (name: string, start: number, seconds: number, more = '') =>
  `class="clip ${name}" data-start="${n(start)}" data-duration="${n(seconds)}" ${more}`;

const VOICE_DELAY = 0.3;
const html: string[] = [];
const zooms: object[] = [];
const captions: { start: number; end: number; text: string }[] = [];
let start = 0;

shots.forEach((shot, index) => {
  const { seconds, say, footage, chapter, card } = shot;
  const number = String(index + 1).padStart(2, '0');
  const id = `s${number}`;
  const alone = chapter ? '' : 'alone';

  if (card) {
    html.push(
      `<section id="${id}" ${clip('scene', start, seconds, 'data-track-index="0" style="inset:0"')} data-at="${start}">${readFileSync(at('cards', `${card}.html`), 'utf8')}</section>`,
    );
  }
  if (footage) {
    const file = find('footage', footage);
    const inside: string[] = [];
    const over: string[] = [];
    if (file && existsSync(at(file))) {
      const total = lengthOf(file);
      const parts = shot.parts?.length ? shot.parts : [{ from: 0 }];
      let time = 0;
      parts.forEach(({ from, to, note }: Part, p) => {
        const length = p === parts.length - 1 ? seconds - time : (to ?? from) - from;
        if (length <= 0) problems.push(`Shot ${number}, part ${p + 1}: no time is left for it.`);
        if (from + length > total + 0.05) {
          problems.push(
            `Shot ${number}, part ${p + 1}: needs ${file} up to ${n(from + length)} s, but it ends at ${n(total)} s.`,
          );
        }
        inside.push(
          `<video id="${id}-v${p}" ${clip('', start + time, length, `data-media-start="${from}" data-track-index="1"`)} src="${file}" muted playsinline></video>`,
        );
        if (note)
          over.push(
            `<p id="${id}-n${p}" ${clip('cut', start + time, Math.min(2, length), 'data-track-index="4"')}>${note}</p>`,
          );
        time += length;
      });
      over.push(
        `<div id="${id}-edge" ${clip('edge', start, seconds, 'data-track-index="3" style="inset:0"')}></div>`,
      );
    } else {
      inside.push(
        `<div id="${id}-empty" ${clip('empty', start, seconds, 'data-track-index="1"')}><p>Placeholder for shot ${index + 1}</p><b class="title">${shot.title}</b><code>${footage}, ${seconds} seconds</code></div>`,
      );
    }
    // A mask is part of the picture, so it stays on its place during a zoom.
    shot.masks?.forEach(({ from = 0, to = seconds, x, y, w, h }, m) => {
      inside.push(
        `<div id="${id}-m${m}" ${clip('mask', start + from, to - from, `data-track-index="2" style="left:${x}%;top:${y}%;width:${w}%;height:${h}%"`)}></div>`,
      );
    });
    html.push(
      `<div class="screen ${alone}"><div class="zoom" id="${id}-zoom">${inside.join('')}</div>${over.join('')}</div>`,
    );
    for (const { from = 0, to = seconds, x, y, scale } of shot.zooms ?? []) {
      zooms.push({ id: `#${id}-zoom`, from: start + from, to: start + to, x, y, scale });
    }
  }
  if (chapter) {
    const items = chapters.map(
      (name) => `<li${name === chapter ? ' class="now"' : ''}>${name}</li>`,
    );
    html.push(
      `<div id="${id}-rail" ${clip('rail', start, seconds, 'data-track-index="5"')}><ol>${items.join('')}</ol></div>`,
    );
  }

  const voice = find('voice', number);
  let speaking = seconds - 2 * VOICE_DELAY;
  if (voice) {
    speaking = lengthOf(voice);
    if (speaking > seconds - VOICE_DELAY) {
      problems.push(
        `Shot ${number}: the voice needs ${n(speaking + 2 * VOICE_DELAY)} seconds, but the shot has ${seconds}.`,
      );
      speaking = seconds - VOICE_DELAY;
    }
    html.push(
      `<audio id="${id}-voice" src="${voice}" data-start="${n(start + VOICE_DELAY)}" data-duration="${n(speaking)}" data-track-index="10" data-volume="1"></audio>`,
    );
  }
  // One caption per sentence, joined while they stay short. Each gets time by its length.
  const lines: string[] = [];
  for (const sentence of say.match(/[^.?!]+[.?!]/g) ?? [say]) {
    const last = lines.at(-1);
    if (last && last.length + sentence.length <= 58) lines[lines.length - 1] = last + sentence;
    else lines.push(sentence.trim());
  }
  const letters = lines.join('').length;
  let time = start + VOICE_DELAY;
  lines.forEach((text, l) => {
    const length = (speaking * text.length) / letters;
    captions.push({ start: time, end: time + length, text });
    const dark = card && card !== 'how' ? 'on-dark' : '';
    html.push(
      `<p id="${id}-c${l}" ${clip(`caption ${alone} ${dark}`, time, length, 'data-track-index="6"')}>${text}</p>`,
    );
    time += length;
  });
  start += seconds;
});

const script = readFileSync(at('../video.md'), 'utf8');
for (const { say, title } of shots) {
  if (!script.includes(`"${say}"`)) problems.push(`"${title}": the words differ from video.md.`);
}

writeFileSync(
  at('index.html'),
  `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=1920, height=1080">
<title>Taughtly</title>
<script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
<style>${readFileSync(at('styles.css'), 'utf8')}</style>
</head>
<body>
<div id="root" data-composition-id="main" data-start="0" data-duration="${start}" data-width="1920" data-height="1080">
${html.join('\n')}
</div>
<script>
const tl = gsap.timeline({ paused: true });
const enter = {
  rise: [{ opacity: 0, y: 28 }, { opacity: 1, y: 0, duration: 0.6, ease: 'power3.out' }],
  wide: [{ scaleX: 0, transformOrigin: '0 0' }, { scaleX: 1, duration: 0.45, ease: 'power3.inOut' }],
  tall: [{ scaleY: 0, transformOrigin: '0 0' }, { scaleY: 1, duration: 0.3, ease: 'power2.in' }],
  dot: [{ scale: 0, transformOrigin: '50% 50%' }, { scale: 1, duration: 0.5, ease: 'back.out(2)' }],
};
for (const element of document.querySelectorAll('[data-in]')) {
  const [before, after] = enter[element.dataset.how ?? 'rise'];
  tl.fromTo(element, before, after, Number(element.closest('[data-at]').dataset.at) + Number(element.dataset.in));
}
for (const { id, from, to, x, y, scale } of ${JSON.stringify(zooms)}) {
  // Puts the chosen point in the middle, without showing anything beyond the edge.
  const shift = (point, size) => Math.min(0, Math.max(size - size * scale, size / 2 - (point / 100) * size * scale));
  tl.to(id, { scale, x: shift(x, 1600), y: shift(y, 900), duration: 0.8, ease: 'power2.inOut' }, from);
  tl.to(id, { scale: 1, x: 0, y: 0, duration: 0.8, ease: 'power2.inOut' }, to - 0.8);
}
window.__timelines['main'] = tl;
</script>
</body>
</html>
`,
);

const stamp = (seconds: number) =>
  new Date(Math.round(seconds * 1000)).toISOString().slice(11, 23).replace('.', ',');
writeFileSync(
  at('captions.srt'),
  captions.map((c, i) => `${i + 1}\n${stamp(c.start)} --> ${stamp(c.end)}\n${c.text}\n`).join('\n'),
);

const missing = shots.filter(({ footage }) => footage && !find('footage', footage)).length;
console.log(
  `${Math.floor(start / 60)}:${String(start % 60).padStart(2, '0')} long, ${missing} recordings missing.`,
);
for (const problem of problems) console.error(`Fix: ${problem}`);
if (problems.length) process.exitCode = 1;
