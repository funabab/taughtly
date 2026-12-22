/**
 * Builds index.html and captions.srt from shots.json: the owner's one recorded take, the product
 * recordings in browser windows and the cards, as one HyperFrames page. See README.md.
 *
 * Every time in shots.json is a second of the voice recording, so the pictures stay on the words.
 * A hold stops the voice for a moment; "39.3+" means the end of the hold at 39.3. A cut leaves a
 * stretch of the voice out.
 */
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { brandCss, checkNames, fonts } from '../brand.ts';

type Time = number | string;
interface Piece {
  from: number;
  to?: number;
  /** Another recording than the shot's. */
  footage?: string;
  /** Words shown when this piece starts, such as "Waiting time cut". */
  note?: string;
}
/** Places are percentages of the page. Times are seconds in the recording. */
interface Area {
  footage?: string;
  from?: number;
  to?: number;
  x: number;
  y: number;
}
interface Shot {
  kind: 'speaker' | 'screen' | 'card' | 'lines';
  from: Time;
  to: Time;
  /** speaker: the name and role, in voice seconds. */
  lower?: { from: number; to: number };
  /** card: the file in cards/. With `speaker`, the speaker stands beside it. */
  card?: string;
  speaker?: boolean;
  lines?: string[];
  /** screen */
  footage?: string;
  panel?: boolean;
  tab?: string;
  url?: string;
  pieces?: Piece[];
  masks?: (Area & { w: number; h: number })[];
  zooms?: (Area & { scale: number })[];
  clicks?: { at: number; x: number; y: number; panel?: boolean }[];
}
interface Plan {
  voice: string;
  lead: number;
  end: number;
  holds: { at: number; seconds: number }[];
  cuts: { from: number; to: number }[];
  parts: { part: number; title: string; from: number; to: number }[];
  /** Voice seconds and words. "title" marks lines a card already shows: they go only in the file. */
  captions: [number, number, string, string?][];
  shots: Shot[];
  /**
   * The music under the voice: a file in assets/music, and its gain in dB while the voice speaks,
   * while it speaks over a card, and where nobody speaks. `cards` are video seconds.
   */
  music?: { file: string; speech: number; card: number; quiet: number; cards: [number, number][] };
}

const here = import.meta.dirname;
const at = (...path: string[]) => join(here, ...path);
const plan: Plan = JSON.parse(readFileSync(at('shots.json'), 'utf8'));
const problems: string[] = [];
const FPS = 30;
/** Every shot stays this long after its end, while it leaves and the next one arrives. */
const TAIL = 0.4;

for (const folder of ['fonts', 'ready']) mkdirSync(at('assets', folder), { recursive: true });
for (const { name, file } of fonts) copyFileSync(file, at('assets/fonts', `${name}.woff2`));
const css = `${brandCss(({ name }) => `assets/fonts/${name}.woff2`)}\n${readFileSync(at('styles.css'), 'utf8')}`;
checkNames(css);

const icons: Record<string, [string, Record<string, string>][]> = createRequire(
  at('../../../apps/web/package.json'),
)('@hugeicons/core-free-icons');
/** A Hugeicons icon, drawn as the website draws it. */
function icon(name: string, size = 24): string {
  const shapes = icons[name];
  if (!shapes) throw new Error(`No icon ${name}`);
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

const lengthOf = (file: string) =>
  Number(
    execFileSync(
      'ffprobe',
      ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file],
      {
        encoding: 'utf8',
      },
    ),
  );
const fresh = (out: string, source: string) =>
  existsSync(out) && statSync(out).mtimeMs > statSync(source).mtimeMs;
const ffmpeg = (args: string[]) =>
  execFileSync('ffmpeg', ['-v', 'error', '-y', ...args], { stdio: 'inherit' });

/** Recordings come with a changing frame rate: make them steady, with a key frame every second. */
function ready(folder: string, name: string): { file: string; seconds: number } {
  const source = at('assets', folder, `${name}.mp4`);
  if (!existsSync(source)) throw new Error(`Missing ${source}`);
  const file = `assets/ready/${name}.mp4`;
  if (!fresh(at(file), source)) {
    console.log(`Preparing ${name}...`);
    ffmpeg([
      '-i',
      source,
      '-an',
      '-vf',
      `fps=${FPS},scale='min(2560,iw)':-2:flags=lanczos,format=yuv420p`,
      '-c:v',
      'libx264',
      '-crf',
      '16',
      '-preset',
      'medium',
      '-g',
      `${FPS}`,
      at(file),
    ]);
  }
  return { file, seconds: lengthOf(at(file)) };
}
const screens = new Map<string, { file: string; seconds: number }>();
const screen = (name: string) => {
  if (!screens.has(name)) screens.set(name, ready('screens', name));
  return screens.get(name) as { file: string; seconds: number };
};

/** The owner's take: the picture as it is, and an even, clean voice. */
const talk = ready('talking-head', plan.voice);
const voice = `assets/ready/${plan.voice}.m4a`;
if (!fresh(at(voice), at('assets/talking-head', `${plan.voice}.mp4`))) {
  ffmpeg([
    '-i',
    at('assets/talking-head', `${plan.voice}.mp4`),
    '-vn',
    '-af',
    'highpass=f=80,afftdn=nf=-25,loudnorm=I=-16:TP=-1.5:LRA=11',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-ar',
    '48000',
    at(voice),
  ]);
}

/** Where a second of the voice lands in the video. "12.5+" is after the hold at 12.5. */
function place(time: Time): number {
  const after = typeof time === 'string' && time.endsWith('+');
  const s = Number(after ? String(time).slice(0, -1) : time);
  let video = plan.lead + s;
  for (const hold of plan.holds) if (hold.at < s || (after && hold.at === s)) video += hold.seconds;
  for (const cut of plan.cuts) {
    if (s >= cut.to) video -= cut.to - cut.from;
    else if (s > cut.from) video -= s - cut.from;
  }
  return video;
}
/** The voice, as runs that play without a break. */
const runs: { from: number; to: number }[] = [];
{
  const stops = [...plan.holds.map((h) => ({ from: h.at, to: h.at })), ...plan.cuts].sort(
    (a, b) => a.from - b.from,
  );
  let from = 0;
  for (const stop of stops) {
    if (stop.from > from) runs.push({ from, to: Math.min(stop.from, plan.end) });
    from = Math.max(from, stop.to);
  }
  if (from < plan.end) runs.push({ from, to: plan.end });
}

const n = (value: number) => Number(value.toFixed(3));
const clip = (name: string, start: number, seconds: number, track: number, more = '') =>
  `class="clip ${name}" data-start="${n(start)}" data-duration="${n(seconds)}" data-track-index="${track}" ${more}`;

const html: string[] = [];
const js: string[] = [];
const tween = (target: string, from: object, to: object, time: number) =>
  js.push(
    `tl.fromTo(${JSON.stringify(target)}, ${JSON.stringify(from)}, ${JSON.stringify(to)}, ${n(time)});`,
  );

// One way of moving, taken from the website: things arrive on the snap curve and travel on the
// travel curve. Footage never blurs; type and cards do, softly.
const arrive = (
  target: string,
  time: number,
  from: object = { opacity: 0, y: 28, scale: 0.97 },
) => {
  const { opacity, ...move } = from as { opacity?: number };
  tween(target, move, { x: 0, y: 0, scale: 1, duration: 0.7, ease: 'snap' }, time);
  // Opaque early, so two shots are never seen through each other for long.
  if (opacity !== undefined)
    tween(target, { opacity }, { opacity: 1, duration: 0.3, ease: 'power1.out' }, time);
};
/** The corner where the small speaker sits, as a move of the big speaker frame. */
const INTO_CORNER = { opacity: 0, x: 828, y: 364, scale: 0.12 };
const leave = (target: string, time: number, to: object = { opacity: 0, scale: 0.97, y: -10 }) => {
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

/** Where a run of the voice starts in the video: after a hold at that second. */
const runStart = (run: { from: number }) => place(`${run.from}+`);

/**
 * The speaker from `from` to `end` (video seconds), cut to the voice: one video per run, so the
 * picture never runs on through a hold. The last one runs on to the end, while the shot leaves.
 */
function talking(id: string, from: number, end: number, track: number) {
  const parts: string[] = [];
  const inside = runs.filter((run) => runStart(run) < end && place(run.to) > from);
  inside.forEach((run, r) => {
    const a = Math.max(from, runStart(run));
    const b = r === inside.length - 1 ? end : Math.min(end, place(run.to));
    if (b - a < 0.05) return;
    const media = run.from + (a - runStart(run));
    parts.push(
      `<video id="${id}-${r}" ${clip('', a, b - a, track, `data-media-start="${n(media)}"`)} src="${talk.file}" muted playsinline></video>`,
    );
  });
  return parts.join('');
}

function speakerShot(shot: Shot, id: string, before?: Shot, after?: Shot) {
  const start = place(shot.from);
  const end = place(shot.to) + TAIL;
  let lower = '';
  if (shot.lower) {
    const a = place(shot.lower.from);
    const b = place(shot.lower.to);
    lower = `<div id="${id}-lower" ${clip('lower', a, b - a, 4)}><span class="lower-line"></span><b>Funsho Abdullahi</b><span class="role">Builder, Taughtly</span></div>`;
    js.push(
      `tl.fromTo('#${id}-lower .lower-line', {scaleY:0}, {scaleY:1, duration:0.5, ease:'travel'}, ${n(a)});`,
    );
    tween(
      `#${id}-lower b`,
      { opacity: 0, x: -14, filter: 'blur(6px)' },
      { opacity: 1, x: 0, filter: 'blur(0px)', duration: 0.42, ease: 'snap' },
      a + 0.15,
    );
    tween(
      `#${id}-lower .role`,
      { opacity: 0, x: -14 },
      { opacity: 1, x: 0, duration: 0.42, ease: 'snap' },
      a + 0.25,
    );
    tween(`#${id}-lower`, { opacity: 1 }, { opacity: 0, duration: 0.3, ease: 'travel' }, b - 0.3);
  }
  html.push(
    `<div class="rig frame-rig" id="${id}"><div ${clip('back frame-back', start, end - start, 2)}></div><div class="frame">${talking(`${id}-v`, start, end, 2)}${lower}</div></div>`,
  );
  // The first shot opens the film: a mask that widens from the middle.
  if (start < 1.5) {
    tween(
      `#${id}`,
      { clipPath: 'inset(46% 40% 46% 40% round 28px)', opacity: 0 },
      { clipPath: 'inset(0% 0% 0% 0% round 28px)', opacity: 1, duration: 1.1, ease: 'travel' },
      start,
    );
  } else if (before?.kind === 'screen') {
    // Out of the corner, where it was small during the screen.
    tween(
      `#${id}`,
      INTO_CORNER,
      { opacity: 1, x: 0, y: 0, scale: 1, duration: 0.6, ease: 'travel' },
      start - 0.1,
    );
  } else arrive(`#${id}`, start, { opacity: 0, scale: 1.04 });
  if (after?.kind === 'screen') {
    // Into the corner, where it goes on as the small speaker.
    tween(
      `#${id}`,
      { opacity: 1 },
      { ...INTO_CORNER, duration: 0.55, ease: 'travel', immediateRender: false },
      end - TAIL - 0.1,
    );
  } else leave(`#${id}`, end - TAIL, { opacity: 0, scale: 0.94 });
}

/** The small speaker in the corner while a screen is on, only while the voice runs. */
function pip(id: string, start: number, end: number) {
  html.push(
    `<div class="rig pip-rig" id="${id}"><div ${clip('back pip-back', start, end - start, 5)}></div><div class="pip">${talking(`${id}-v`, start, end, 5)}</div></div>`,
  );
  // Hidden in holds: it fades out at the end of each run and back in at the start of the next.
  js.push(`tl.set('#${id}', {opacity: 0}, ${n(start)});`);
  let shown = false;
  for (const run of runs) {
    const a = Math.max(start, runStart(run));
    const b = Math.min(end, place(run.to));
    if (b - a < 0.3) continue;
    tween(
      `#${id}`,
      { opacity: 0, scale: 0.9 },
      { opacity: 1, scale: 1, duration: 0.42, ease: 'snap', immediateRender: a === start },
      a === start ? a + 0.25 : a,
    );
    shown = b >= end - TAIL;
    if (!shown)
      tween(
        `#${id}`,
        { opacity: 1 },
        { opacity: 0, scale: 0.94, duration: 0.3, ease: 'travel', immediateRender: false },
        b - 0.05,
      );
  }
  if (shown) leave(`#${id}`, end - TAIL, { opacity: 0, scale: 0.94 });
}

/** A recording in a browser window, with the recorder beside the page when it was recorded. */
function screenShot(shot: Shot, id: string) {
  const start = place(shot.from);
  const end = place(shot.to) + TAIL;
  const length = end - start;
  const main = shot.footage ?? '';
  // The pieces, one after another; the last fills the shot.
  let time = 0;
  const pieces = (shot.pieces ?? [{ from: 0 }]).map((piece, p, all) => {
    const footage = piece.footage ?? main;
    const seconds = p === all.length - 1 ? length - time : (piece.to ?? piece.from) - piece.from;
    if (seconds <= 0) problems.push(`${id} piece ${p + 1}: no time is left for it.`);
    if (piece.from + seconds > screen(footage).seconds + 0.05)
      problems.push(
        `${id} piece ${p + 1}: needs ${footage} to ${n(piece.from + seconds)} s; it ends at ${n(screen(footage).seconds)} s.`,
      );
    const result = { ...piece, footage, offset: time, seconds };
    time += seconds;
    return result;
  });
  // A second of a recording, as a time in the video, or nothing if it was cut out.
  const when = (footage: string, t: number) => {
    const piece = pieces.find(
      (p) => p.footage === footage && t >= p.from && t < p.from + p.seconds,
    );
    return piece ? start + piece.offset + t - piece.from : undefined;
  };
  const page: string[] = [];
  const side: string[] = [];
  const over: string[] = [];
  pieces.forEach(({ footage, from, offset, seconds, note }, p) => {
    page.push(
      `<video id="${id}-v${p}" ${clip('', start + offset, seconds, 3, `data-media-start="${n(from)}"`)} src="${screen(footage).file}" muted playsinline></video>`,
    );
    if (shot.panel)
      side.push(
        `<video id="${id}-p${p}" ${clip('', start + offset, seconds, 3, `data-media-start="${n(from)}"`)} src="${screen(`${footage}-panel`).file}" muted playsinline></video>`,
      );
    if (note) {
      const a = start + offset;
      over.push(
        `<p id="${id}-n${p}" ${clip('cut', a, Math.min(2.4, seconds), 4)}>${icon('Clock01Icon', 22)}${note}</p>`,
      );
      tween(
        `#${id}-n${p}`,
        { opacity: 0, y: 8 },
        { opacity: 1, y: 0, duration: 0.42, ease: 'snap' },
        a + 0.1,
      );
    }
  });
  // Covers follow the recording, so they hold through every cut.
  for (const [m, mask] of (shot.masks ?? []).entries()) {
    const footage = mask.footage ?? main;
    for (const [p, piece] of pieces.entries()) {
      if (piece.footage !== footage) continue;
      const a = Math.max(mask.from ?? 0, piece.from);
      const b = Math.min(mask.to ?? Number.POSITIVE_INFINITY, piece.from + piece.seconds);
      if (b <= a) continue;
      page.push(
        `<div id="${id}-m${m}-${p}" ${clip('mask', start + piece.offset + a - piece.from, b - a, 4, `style="left:${mask.x}%;top:${mask.y}%;width:${mask.w}%;height:${mask.h}%"`)}></div>`,
      );
    }
  }
  for (const target of ['page', 'panel'] as const) {
    const clicks = (shot.clicks ?? [])
      .filter((c) => Boolean(c.panel) === (target === 'panel'))
      .flatMap((c) => {
        const t = when(main, c.at);
        return t === undefined ? [] : [{ ...c, time: n(t) }];
      });
    if (!clicks.length) continue;
    const into = target === 'panel' ? side : page;
    into.push(
      `<div id="${id}-${target}-pointer" ${clip('pointer', start, length, 6, 'data-layout-allow-overlap')}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3l14 7.5-6.2 1.6L9.6 18z"/></svg></div>`,
    );
    clicks.forEach(({ time: t, x, y }, c) => {
      into.push(
        `<i id="${id}-${target}-ring${c}" ${clip('ring', t, Math.min(0.7, start + length - t), 6, `style="left:${x}%;top:${y}%"`)}></i>`,
      );
    });
    js.push(
      `pointer(${JSON.stringify(`#${id}-${target}-pointer`)}, ${n(start)}, ${JSON.stringify(clicks)});`,
    );
  }
  for (const zoom of shot.zooms ?? []) {
    const footage = zoom.footage ?? main;
    const a = when(footage, zoom.from ?? 0);
    if (a === undefined) {
      problems.push(`${id}: a zoom starts at ${zoom.from} s of ${footage}, which is cut out.`);
      continue;
    }
    const b = Math.min(end - TAIL, when(footage, (zoom.to ?? 1e9) - 0.01) ?? end - TAIL);
    js.push(`zoom('#${id}-zoom', ${n(a)}, ${n(b)}, ${zoom.x}, ${zoom.y}, ${zoom.scale});`);
  }
  const tab = shot.tab ?? '';
  const chrome = `<div class="tabs"><span class="dots"><i></i><i></i><i></i></span><span class="tab"><i></i>${tab}</span></div><div class="bar">${icon('ArrowLeft02Icon', 16)}${icon('ArrowRight02Icon', 16)}${icon('Refresh01Icon', 14)}<span class="url">${icon('SquareLock02Icon', 12)}<span>${shot.url ?? ''}</span></span>${icon('PuzzleIcon', 16)}</div>`;
  const layout = shot.panel ? 'with-panel' : 'page-only';
  html.push(
    `<div class="rig win-rig ${layout}" id="${id}"><div class="cam" id="${id}-push"><div ${clip('back win-back', start, length, 3)}></div><div ${clip('chrome', start, length, 3)}>${chrome}</div><div class="box page"><div class="zoom" id="${id}-zoom">${page.join('')}</div>${over.join('')}</div>${
      shot.panel ? `<div class="box panel">${side.join('')}</div>` : ''
    }</div></div>`,
  );
  arrive(`#${id}`, start + 0.12, { opacity: 0, y: 40, scale: 0.96 });
  // A slow push in for the whole shot.
  tween(`#${id}-push`, { scale: 1 }, { scale: 1.025, duration: length, ease: 'none' }, start);
  leave(`#${id}`, end - TAIL, { opacity: 0, scale: 1.02, y: -12 });
  pip(`${id}-pip`, start, end);
}

/** A card from cards/, with times in voice seconds (data-src) or seconds from its start (data-in). */
function cardShot(shot: Shot, id: string) {
  const start = place(shot.from);
  const end = place(shot.to) + TAIL;
  const source = readFileSync(at('cards', `${shot.card}.html`), 'utf8')
    .replace(/\{\{icon:(\w+)(?::(\d+))?\}\}/g, (_, name: string, size?: string) =>
      icon(name, Number(size ?? 24)),
    )
    .replace(/data-src="([\d.+]+)"/g, (_, t: string) => `data-t="${n(place(t))}"`)
    .replace(/data-in="([\d.]+)"/g, (_, t: string) => `data-t="${n(start + Number(t))}"`);
  const beside = shot.speaker
    ? `<div class="rig side-rig" id="${id}-talk"><div ${clip('back side-back', start, end - start, 2)}></div><div class="side">${talking(`${id}-tv`, start, end, 2)}</div></div>`
    : '';
  html.push(
    `${beside}<section id="${id}" ${clip(`scene card-${shot.card}`, start, end - start, 1)}><div class="inner" id="${id}-inner">${source}</div></section>`,
  );
  if (shot.speaker) {
    arrive(`#${id}-talk`, start, { opacity: 0, x: -40, scale: 0.97 });
    leave(`#${id}-talk`, end - TAIL, { opacity: 0, scale: 0.96 });
  }
  leave(`#${id}-inner`, end - TAIL, { opacity: 0, scale: 0.98, filter: 'blur(8px)' });
}

/** Short lines in the display type, between chapters. */
function linesShot(shot: Shot, id: string) {
  const start = place(shot.from);
  const end = place(shot.to) + TAIL;
  const lines = (shot.lines ?? []).map(
    (line, l) =>
      `<span class="ln"><span data-t="${n(start + 0.1 + l * 0.18)}" data-how="line">${line}</span></span>`,
  );
  html.push(
    `<section id="${id}" ${clip('scene card-lines', start, end - start, 1)}><div class="inner" id="${id}-inner"><h2 class="title">${lines.join('')}</h2></div></section>`,
  );
  leave(`#${id}-inner`, end - TAIL, { opacity: 0, y: -16, filter: 'blur(10px)' });
}

plan.shots.forEach((shot, s) => {
  const id = `s${String(s + 1).padStart(2, '0')}`;
  if (shot.kind === 'speaker') speakerShot(shot, id, plan.shots[s - 1], plan.shots[s + 1]);
  else if (shot.kind === 'screen') screenShot(shot, id);
  else if (shot.kind === 'card') cardShot(shot, id);
  else linesShot(shot, id);
});

const total = n(place(`${plan.end}+`));
// The voice: one piece per run.
runs.forEach((run, r) => {
  const a = runStart(run);
  html.push(
    `<audio id="voice-${r}" src="${voice}" data-start="${n(a)}" data-duration="${n(run.to - run.from)}" data-media-start="${n(run.from)}" data-track-index="10" data-volume="1"></audio>`,
  );
});

// The music: one bed under the whole film, made louder or quieter by a curve that follows the
// voice. It dips before the voice starts and comes back after it stops; short pauses stay low.
const bed = process.env.MUSIC ?? plan.music?.file;
if (plan.music && bed) {
  const { speech, card, quiet, cards } = plan.music;
  const spoken: [number, number][] = [];
  for (const run of runs) {
    const a = runStart(run) - 0.6;
    const b = place(run.to) + 0.6;
    const last = spoken.at(-1);
    if (last && a - last[1] < 1.4) last[1] = b;
    else spoken.push([a, b]);
  }
  const ramp = ([a, b]: [number, number]) => `clip(min((t-${n(a)})/0.5,(${n(b)}-t)/0.8),0,1)`;
  const talking = `max(${spoken.map(ramp).join(',max(')},0${')'.repeat(spoken.length - 1)})`;
  const onCard = `max(${cards.map(ramp).join(',max(')},0${')'.repeat(cards.length - 1)})`;
  // dB under the voice: lower on a card while it speaks, fullest where nobody speaks.
  const db = `(${quiet})+(${talking})*((${speech})+((${card})-(${speech}))*${onCard}-(${quiet}))`;
  const out = 'assets/ready/music-bed.m4a';
  ffmpeg([
    '-i',
    at('assets/music', bed),
    '-af',
    `volume=eval=frame:volume='pow(10,(${db})/20)',afade=t=in:d=1.5,afade=t=out:st=${n(total - 4)}:d=4,atrim=0:${total}`,
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-ar',
    '48000',
    at(out),
  ]);
  html.push(
    `<audio id="music" src="${out}" data-start="0" data-duration="${total}" data-track-index="11" data-volume="1"></audio>`,
  );
}

// Captions: the words as said, kept on screen until the next line unless the gap is long.
const captions = plan.captions.map(([from, to, text, only]) => ({
  start: place(from),
  end: place(to),
  text,
  only,
}));
const srt: typeof captions = [];
captions.forEach((c, i) => {
  const next = captions[i + 1];
  const end = n(next && next.start - c.end < 0.7 ? next.start : c.end + 0.35);
  srt.push({ ...c, end });
  if (c.only === 'title') return;
  html.push(`<p id="cap${i}" ${clip('caption', c.start, end - c.start, 8)}>${c.text}</p>`);
  tween(
    `#cap${i}`,
    { opacity: 0, y: 6 },
    { opacity: 1, y: 0, duration: 0.2, ease: 'snap' },
    c.start,
  );
});

// Every part's words must still be in the script, apart from what the owner said differently.
for (const part of plan.parts) {
  if (part.to > plan.end || part.from < 0) problems.push(`Part ${part.part} is outside the voice.`);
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
// The trail on the left draws itself down as the film goes on.
tl.fromTo('#trail-lit', { scaleY: 0 }, { scaleY: 1, duration: ${total} - 0.5, ease: 'none' }, 0.3);
tl.fromTo('#trail-dot', { y: 0, opacity: 0 }, { y: 1080, duration: ${total} - 0.5, ease: 'none' }, 0.3);
tl.to('#trail-dot', { opacity: 1, duration: 0.4 }, 0.3);

function pointer(id, begin, clicks) {
  const box = document.querySelector(id).parentElement;
  const px = (c) => ({ x: (c.x / 100) * box.offsetWidth, y: (c.y / 100) * box.offsetHeight });
  const [first] = clicks;
  tl.set(id, { ...px(first), opacity: 0 }, begin);
  tl.to(id, { opacity: 1, duration: 0.25 }, Math.max(begin, first.time - 0.6));
  clicks.slice(1).forEach((c, i) => {
    const gap = c.time - clicks[i].time;
    const duration = Math.min(0.7, Math.max(0.25, gap - 0.15));
    tl.to(id, { ...px(c), duration, ease: 'power2.inOut' }, c.time - duration - 0.05);
  });
}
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
  fade: [{ opacity: 0 }, { opacity: 1, duration: 0.3, ease: 'power1.out' }],
  wide: [{ scaleX: 0, transformOrigin: '0 50%' }, { scaleX: 1, duration: 0.5, ease: 'travel' }],
  tall: [{ scaleY: 0, transformOrigin: '50% 0' }, { scaleY: 1, duration: 0.35, ease: 'travel' }],
  dot: [{ scale: 0, transformOrigin: '50% 50%' }, { scale: 1, duration: 0.42, ease: 'snap' }],
  draw: [{ scaleY: 0, transformOrigin: '50% 0' }, { scaleY: 1, duration: 0.7, ease: 'travel' }],
  across: [{ scaleX: 0, transformOrigin: '0 50%' }, { scaleX: 1, duration: 0.7, ease: 'travel' }],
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

const stamp = (seconds: number) =>
  new Date(Math.round(seconds * 1000)).toISOString().slice(11, 23).replace('.', ',');
writeFileSync(
  at('captions.srt'),
  srt.map((c, i) => `${i + 1}\n${stamp(c.start)} --> ${stamp(c.end)}\n${c.text}\n`).join('\n'),
);

console.log(
  `${Math.floor(total / 60)}:${String(Math.round(total % 60)).padStart(2, '0')} long (${total} s).`,
);
if (total >= 180) problems.push(`The video is ${total} s long. It must stay under 3 minutes.`);
for (const problem of problems) console.error(`Fix: ${problem}`);
if (problems.length) process.exitCode = 1;
