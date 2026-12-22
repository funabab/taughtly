/**
 * Builds index.html for one demo clip from clips/<name>.json: real recordings in a browser window,
 * a title card, an end card and captions on screen, with no sound. See README.md.
 *
 * Usage: node build.ts <name> [--narrated]
 *
 * With --narrated the captions are left off: the narrated cut carries them as a WebVTT track, and
 * narrate.py lays the voice over it (see README.md).
 *
 * The look is the launch video's (docs/submission/video on m0/submission): the same styles, the
 * same browser window, strands, trail and punch-ins. Every time in a clip file is a second of the
 * finished clip, except inside a screen, where `pieces`, `zooms` and `clicks` use seconds of the
 * recording.
 */

import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { brandCss, checkNames, fonts } from './brand.ts';

interface Piece {
  from: number;
  to?: number;
  footage?: string;
  /** Words shown when this piece starts, such as "Waiting time cut". */
  note?: string;
}
interface Shot {
  kind: 'title' | 'screen' | 'end';
  from: number;
  to: number;
  footage?: string;
  tab?: string;
  url?: string;
  pieces?: Piece[];
  /** A punch in to a point, as percentages of the page, from `from` to `to` seconds of recording. */
  zooms?: { footage?: string; from: number; to: number; x: number; y: number; scale: number }[];
  /** A ring where something was clicked, in seconds of the recording and percentages of the page. */
  clicks?: { at: number; x: number; y: number }[];
}
interface Clip {
  /** The title card: a small line above, and the title in the display type. */
  eyebrow: string;
  title: string[];
  /** The end card's small line: the feature's limits. */
  limits: string;
  captions: [number, number, string][];
  /** What the voice says in the narrated cut, from the given second of the clip. */
  narration?: [number, string][];
  shots: Shot[];
  /** The second of the finished clip that encode.sh uses as the poster image. */
  poster?: number;
}

const here = import.meta.dirname;
const at = (...path: string[]) => join(here, ...path);
const name = process.argv[2];
const narrated = process.argv.includes('--narrated');
if (!name || !existsSync(at('clips', `${name}.json`))) {
  console.error('Usage: node build.ts <name>, with clips/<name>.json');
  process.exit(1);
}
const clip: Clip = JSON.parse(readFileSync(at('clips', `${name}.json`), 'utf8'));
const problems: string[] = [];
/** Every shot stays this long after its end, while it leaves and the next one arrives. */
const TAIL = 0.4;

mkdirSync(at('assets/fonts'), { recursive: true });
for (const { name: font, file } of fonts) copyFileSync(file, at('assets/fonts', `${font}.woff2`));
const css = `${brandCss(({ name: font }) => `assets/fonts/${font}.woff2`)}\n${readFileSync(at('styles.css'), 'utf8')}`;
checkNames(css);

const icons: Record<string, [string, Record<string, string>][]> = createRequire(
  at('../../apps/web/package.json'),
)('@hugeicons/core-free-icons');
/** A Hugeicons icon, drawn as the website draws it. */
function icon(iconName: string, size = 24): string {
  const shapes = icons[iconName];
  if (!shapes) throw new Error(`No icon ${iconName}`);
  const body = shapes
    .map(([tag, attrs]) => {
      const list = Object.entries(attrs)
        .filter(([key]) => key !== 'key')
        .map(([key, value]) => `${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}="${value}"`);
      return `<${tag} ${list.join(' ')}/>`;
    })
    .join('');
  return `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true">${body}</svg>`;
}

const lengths = new Map<string, number>();
function lengthOf(footage: string): number {
  if (!lengths.has(footage)) {
    const file = at('assets/screens', `${footage}.mp4`);
    if (!existsSync(file)) throw new Error(`Missing ${file}`);
    const seconds = Number(
      execFileSync(
        'ffprobe',
        ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file],
        { encoding: 'utf8' },
      ),
    );
    lengths.set(footage, seconds);
  }
  return lengths.get(footage) as number;
}

const n = (value: number) => Number(value.toFixed(3));
const timed = (cls: string, start: number, seconds: number, track: number, more = '') =>
  `class="clip ${cls}" data-start="${n(start)}" data-duration="${n(seconds)}" data-track-index="${track}" ${more}`;

const html: string[] = [];
const js: string[] = [];
const tween = (target: string, from: object, to: object, time: number) =>
  js.push(
    `tl.fromTo(${JSON.stringify(target)}, ${JSON.stringify(from)}, ${JSON.stringify(to)}, ${n(time)});`,
  );
const arrive = (target: string, time: number, from: object) => {
  const { opacity, ...move } = from as { opacity?: number };
  tween(target, move, { x: 0, y: 0, scale: 1, duration: 0.7, ease: 'snap' }, time);
  if (opacity !== undefined)
    tween(target, { opacity }, { opacity: 1, duration: 0.3, ease: 'power1.out' }, time);
};
const leave = (target: string, time: number, to: object) => {
  const { opacity, ...move } = to as { opacity?: number };
  tween(
    target,
    { opacity: 1 },
    { ...move, duration: TAIL, ease: 'travel', immediateRender: false },
    time,
  );
  if (opacity !== undefined)
    tween(
      target,
      { opacity: 1 },
      { opacity, duration: 0.24, ease: 'power1.in', immediateRender: false },
      time,
    );
};

const MARK = (t: number) => `<svg class="mark" viewBox="0 0 54 55" aria-hidden="true">
  <rect data-t="${n(t)}" data-how="wide" width="54" height="15" rx="3" />
  <rect data-t="${n(t + 0.2)}" data-how="tall" x="19.5" y="15" width="15" height="17" />
  <circle data-t="${n(t + 0.35)}" data-how="dot" cx="27" cy="44" r="10.5" />
</svg>`;

function titleShot(shot: Shot, id: string) {
  const end = shot.to + TAIL;
  const lines = clip.title
    .map(
      (line, l) =>
        `<span class="ln"><span data-t="${n(shot.from + 0.35 + l * 0.16)}" data-how="line">${line}</span></span>`,
    )
    .join('');
  html.push(
    `<section id="${id}" ${timed('scene card-feature', shot.from, end - shot.from, 1)}><div class="inner" id="${id}-inner">${MARK(shot.from + 0.05)}<p class="eyebrow" data-t="${n(shot.from + 0.25)}">${clip.eyebrow}</p><h1 class="title">${lines}</h1></div></section>`,
  );
  leave(`#${id}-inner`, end - TAIL, { opacity: 0, scale: 0.98, filter: 'blur(8px)' });
}

function endShot(shot: Shot, id: string) {
  const end = shot.to;
  const t = shot.from + 0.1;
  html.push(
    `<section id="${id}" ${timed('scene card-end', shot.from, end - shot.from, 1)}><div class="inner" id="${id}-inner"><div class="end-glow" data-t="${n(t)}" data-how="glow"></div>${MARK(t)}<p class="name title" data-t="${n(t + 0.15)}">Taughtly</p><p class="limits" data-t="${n(t + 0.45)}">${clip.limits}</p><p class="site" data-t="${n(t + 0.7)}">${icon('Globe02Icon', 22)}taughtly.devfunsho.me</p></div></section>`,
  );
}

/** A recording in a browser window, as in the launch video. */
function screenShot(shot: Shot, id: string) {
  const start = shot.from;
  const end = shot.to + TAIL;
  const length = end - start;
  const main = shot.footage ?? '';
  let time = 0;
  const pieces = (shot.pieces ?? [{ from: 0 }]).map((piece, p, all) => {
    const footage = piece.footage ?? main;
    const seconds = p === all.length - 1 ? length - time : (piece.to ?? piece.from) - piece.from;
    if (seconds <= 0) problems.push(`${id} piece ${p + 1}: no time is left for it.`);
    if (piece.from + seconds > lengthOf(footage) + 0.05)
      problems.push(
        `${id} piece ${p + 1}: needs ${footage} to ${n(piece.from + seconds)} s; it ends at ${n(lengthOf(footage))} s.`,
      );
    const result = { ...piece, footage, offset: time, seconds };
    time += seconds;
    return result;
  });
  const when = (footage: string, t: number) => {
    const piece = pieces.find(
      (p) => p.footage === footage && t >= p.from && t < p.from + p.seconds,
    );
    return piece ? start + piece.offset + t - piece.from : undefined;
  };
  const page: string[] = [];
  const over: string[] = [];
  pieces.forEach(({ footage, from, offset, seconds, note }, p) => {
    page.push(
      `<video id="${id}-v${p}" ${timed('', start + offset, seconds, 3, `data-media-start="${n(from)}"`)} src="assets/screens/${footage}.mp4" muted playsinline></video>`,
    );
    if (note) {
      const a = start + offset;
      over.push(
        `<p id="${id}-n${p}" ${timed('cut', a, Math.min(2.4, seconds), 4)}>${icon('Clock01Icon', 22)}${note}</p>`,
      );
      tween(
        `#${id}-n${p}`,
        { opacity: 0, y: 8 },
        { opacity: 1, y: 0, duration: 0.42, ease: 'snap' },
        a + 0.1,
      );
    }
  });
  (shot.clicks ?? []).forEach(({ at: t, x, y }, c) => {
    const v = when(main, t);
    if (v === undefined) {
      problems.push(`${id}: a click at ${t} s is cut out.`);
      return;
    }
    page.push(
      `<i id="${id}-ring${c}" ${timed('ring', v, Math.min(0.7, end - v), 6, `style="left:${x}%;top:${y}%"`)}></i>`,
    );
  });
  for (const zoom of shot.zooms ?? []) {
    const footage = zoom.footage ?? main;
    const a = when(footage, zoom.from);
    if (a === undefined) {
      problems.push(`${id}: a zoom starts at ${zoom.from} s of ${footage}, which is cut out.`);
      continue;
    }
    const b = Math.min(end - TAIL, when(footage, zoom.to - 0.01) ?? end - TAIL);
    js.push(`zoom('#${id}-zoom', ${n(a)}, ${n(b)}, ${zoom.x}, ${zoom.y}, ${zoom.scale});`);
  }
  const chrome = `<div class="tabs"><span class="dots"><i></i><i></i><i></i></span><span class="tab"><i></i>${shot.tab ?? ''}</span></div><div class="bar">${icon('ArrowLeft02Icon', 16)}${icon('ArrowRight02Icon', 16)}${icon('Refresh01Icon', 14)}<span class="url">${icon('SquareLock02Icon', 12)}<span>${shot.url ?? ''}</span></span>${icon('PuzzleIcon', 16)}</div>`;
  html.push(
    `<div class="rig win-rig page-only" id="${id}"><div class="cam" id="${id}-push"><div ${timed('back win-back', start, length, 3)}></div><div ${timed('chrome', start, length, 3)}>${chrome}</div><div class="box page"><div class="zoom" id="${id}-zoom">${page.join('')}</div>${over.join('')}</div></div></div>`,
  );
  arrive(`#${id}`, start + 0.12, { opacity: 0, y: 40, scale: 0.96 });
  tween(`#${id}-push`, { scale: 1 }, { scale: 1.025, duration: length, ease: 'none' }, start);
  leave(`#${id}`, end - TAIL, { opacity: 0, scale: 1.02, y: -12 });
}

clip.shots.forEach((shot, s) => {
  const id = `s${s + 1}`;
  if (shot.kind === 'title') titleShot(shot, id);
  else if (shot.kind === 'end') endShot(shot, id);
  else screenShot(shot, id);
});
const total = n(Math.max(...clip.shots.map((s) => s.to)));
if (total < 20 || total > 45) problems.push(`The clip is ${total} s long. Keep it 20 to 45 s.`);

(narrated ? [] : clip.captions).forEach(([from, to, text], i) => {
  html.push(`<p id="cap${i}" ${timed('caption', from, to - from, 8)}>${text}</p>`);
  tween(`#cap${i}`, { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.25, ease: 'snap' }, from);
});

writeFileSync(
  at('index.html'),
  `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=1920, height=1080">
<title>Taughtly: ${clip.title.join(' ')}</title>
<script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
<script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/CustomEase.min.js"></script>
<style>${css}</style>
</head>
<body>
<div id="root" class="dark" data-composition-id="main" data-start="0" data-duration="${total}" data-width="1920" data-height="1080">
<div class="wash" aria-hidden="true"></div>
<canvas id="strands" width="2080" height="1080" aria-hidden="true"></canvas>
<div class="trail" aria-hidden="true"><i class="trail-lit" id="trail-lit"></i><b class="trail-dot" id="trail-dot"></b></div>
${html.join('\n')}
</div>
<script>
gsap.registerPlugin(CustomEase);
CustomEase.create('snap', 'M0,0 C0.23,1 0.32,1 1,1');
CustomEase.create('travel', 'M0,0 C0.77,0 0.175,1 1,1');
const tl = gsap.timeline({ paused: true });

// The strands from the website: a loose bundle of lines along a curve, faint, fading at both ends.
const strands = document.getElementById('strands');
const context = strands.getContext('2d');
context.strokeStyle = getComputedStyle(document.getElementById('root')).getPropertyValue('--tl-ink');
function draw(curve) {
  const SAMPLES = 140, SHADES = 24, STRANDS = 44;
  const shades = Array.from({ length: SHADES }, () => new Path2D());
  for (let strand = 0; strand < STRANDS; strand++) {
    const side = (strand / (STRANDS - 1)) * 2 - 1;
    const wander = Math.sin(strand * 12.9898) * 0.15;
    let px = 0, py = 0, shade = -1;
    for (let step = 0; step <= SAMPLES; step++) {
      const t = step / SAMPLES, u = 1 - t;
      const pt = (a) => u ** 3 * curve.from[a] + 3 * u ** 2 * t * curve.out[a] + 3 * u * t ** 2 * curve.in[a] + t ** 3 * curve.to[a];
      const sl = (a) => u ** 2 * (curve.out[a] - curve.from[a]) + 2 * u * t * (curve.in[a] - curve.out[a]) + t ** 2 * (curve.to[a] - curve.in[a]);
      const dx = sl('x'), dy = sl('y');
      const length = Math.hypot(dx, dy) || 1;
      const turn = t * 4 + side * 0.55;
      const spread = curve.loose * (0.2 + 0.8 * Math.sin(Math.PI * t));
      const off = spread * (side * Math.cos(turn) + wander * Math.sin(t * 9 + strand));
      const qx = pt('x') - (dy / length) * off, qy = pt('y') + (dx / length) * off;
      const fade = Math.min(1, t / 0.35, u / 0.25);
      const facing = (1 + side * Math.sin(turn)) / 2;
      const next = Math.min(SHADES - 1, Math.floor((0.25 + 0.75 * facing) * fade * SHADES));
      if (step > 0) {
        if (next !== shade) shades[next].moveTo(px, py);
        shades[next].lineTo(qx, qy);
        shade = next;
      }
      px = qx; py = qy;
    }
  }
  context.lineWidth = 0.9;
  shades.forEach((path, index) => { context.globalAlpha = index / (SHADES - 1); context.stroke(path); });
}
draw({ from: { x: 1420, y: -80 }, out: { x: 1900, y: 260 }, in: { x: 1560, y: 820 }, to: { x: 2120, y: 1060 }, loose: 120 });
draw({ from: { x: -40, y: 900 }, out: { x: 420, y: 760 }, in: { x: 180, y: 160 }, to: { x: 640, y: -60 }, loose: 70 });
tl.fromTo('#strands', { opacity: 0, x: 0 }, { opacity: 0.3, duration: 1.6, ease: 'power1.out' }, 0);
tl.to('#strands', { x: -120, duration: ${total}, ease: 'none' }, 0);
tl.fromTo('#trail-lit', { scaleY: 0 }, { scaleY: 1, duration: ${total} - 0.5, ease: 'none' }, 0.3);
tl.fromTo('#trail-dot', { y: 0, opacity: 0 }, { y: 1080, duration: ${total} - 0.5, ease: 'none' }, 0.3);
tl.to('#trail-dot', { opacity: 1, duration: 0.4 }, 0.3);

function zoom(id, from, to, x, y, scale) {
  const box = document.querySelector(id).parentElement;
  const w = box.offsetWidth, h = box.offsetHeight;
  // Puts the point in the middle without showing anything beyond the edge.
  const shift = (p, size) => Math.min(0, Math.max(size - size * scale, size / 2 - (p / 100) * size * scale));
  const d = Math.min(0.8, (to - from) / 2.5);
  tl.to(id, { scale, x: shift(x, w), y: shift(y, h), duration: d, ease: 'travel' }, from);
  tl.to(id, { scale: 1, x: 0, y: 0, duration: d, ease: 'travel' }, to - d);
}
${js.join('\n')}
const enter = {
  line: [{ yPercent: 112 }, { yPercent: 0, duration: 0.75, ease: 'snap' }],
  rise: [{ opacity: 0, y: 14, filter: 'blur(6px)' }, { opacity: 1, y: 0, filter: 'blur(0px)', duration: 0.42, ease: 'snap' }],
  wide: [{ scaleX: 0, transformOrigin: '0 50%' }, { scaleX: 1, duration: 0.5, ease: 'travel' }],
  tall: [{ scaleY: 0, transformOrigin: '50% 0' }, { scaleY: 1, duration: 0.35, ease: 'travel' }],
  dot: [{ scale: 0, transformOrigin: '50% 50%' }, { scale: 1, duration: 0.42, ease: 'snap' }],
  glow: [{ opacity: 0, scale: 0.6 }, { opacity: 1, scale: 1, duration: 1.2, ease: 'snap' }],
};
for (const el of document.querySelectorAll('[data-t]')) {
  const [before, after] = enter[el.dataset.how ?? 'rise'];
  tl.fromTo(el, before, after, Number(el.dataset.t));
}
for (const ring of document.querySelectorAll('.ring')) {
  tl.fromTo(ring, { scale: 0.3, opacity: 0.9 }, { scale: 1.6, opacity: 0, duration: 0.55, ease: 'power2.out' }, Number(ring.dataset.start));
}
window.__timelines = window.__timelines || {};
window.__timelines['main'] = tl;
</script>
</body>
</html>
`,
);

console.log(`${name}: ${total} s.`);
for (const problem of problems) console.error(`Fix: ${problem}`);
if (problems.length) process.exitCode = 1;
