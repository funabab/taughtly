/**
 * Builds index.html and captions.srt from shots.json. The talking head, the screens and the cards
 * become one HyperFrames page. Anything missing becomes a labelled placeholder, so the video can
 * always be rendered. See README.md.
 */
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { brandCss, checkNames, fonts } from '../brand.ts';

/** A piece of a recording, in seconds from its start. The last piece fills the shot. */
interface Piece {
  from: number;
  to?: number;
  /** Words shown when this piece starts, such as "Waiting time cut". */
  note?: string;
}
/** Places are percentages of the website's page. Zoom times are seconds in the shot; cover times are seconds in the recording. */
interface Area {
  from?: number;
  to?: number;
  x: number;
  y: number;
}
interface Screen {
  shot: number;
  title: string;
  /** Name of the recording in assets/screens, without the extension. */
  footage: string;
  /** The recorder's side panel, recorded at the same time, in `<footage>-panel`. */
  panel?: boolean;
  /** Length in the video. The last screen of a part fills the rest. */
  seconds?: number;
  /** In an on-camera part: when the screen cuts in, in seconds from the start of the part. */
  at?: number;
  pieces?: Piece[];
  masks?: (Area & { w: number; h: number; panel?: boolean })[];
  zooms?: (Area & { scale: number })[];
  /** Where the pointer clicks: seconds in the recording, and a place on the page or the panel. */
  clicks?: { at: number; x: number; y: number; panel?: boolean }[];
}
interface Part {
  part?: number;
  title: string;
  /** Name of the talking-head file in assets/talking-head, without the extension. */
  file?: string;
  on?: 'camera' | 'screen';
  /** Planned length, used until the talking head arrives. */
  seconds: number;
  say?: string;
  /** The take to use: seconds in the talking-head file. */
  take?: { from: number; to: number };
  screens?: Screen[];
  /** A card shown beside the speaker. */
  beside?: string;
  card?: string;
}
interface Word {
  text: string;
  start: number;
  end: number;
}

const here = import.meta.dirname;
const at = (...path: string[]) => join(here, ...path);
const { parts }: { parts: Part[] } = JSON.parse(readFileSync(at('shots.json'), 'utf8'));
const problems: string[] = [];
const PAD = 0.35;
const FPS = 30;

for (const folder of ['fonts', 'screens', 'talking-head', 'ready'])
  mkdirSync(at('assets', folder), { recursive: true });
for (const { name, file } of fonts) copyFileSync(file, at('assets/fonts', `${name}.woff2`));
const css = `${brandCss(({ name }) => `assets/fonts/${name}.woff2`)}\n${readFileSync(at('styles.css'), 'utf8')}`;
checkNames(css);

/** Finds a file by its name without the extension, so any format works. */
function find(folder: string, name: string): string | undefined {
  const file = readdirSync(at('assets', folder)).find(
    (f) => f.replace(/\.[^.]+$/, '') === name && !f.endsWith('.json'),
  );
  return file && at('assets', folder, file);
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

/**
 * Screen recordings come with a changing frame rate. Make them steady, with a key frame every
 * second, so the renderer can seek them.
 */
function readyScreen(name: string): string | undefined {
  const source = find('screens', name);
  if (!source) return undefined;
  const out = `assets/ready/${name}.mp4`;
  if (!fresh(at(out), source)) {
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
      at(out),
    ]);
  }
  return out;
}

/** The talking head: a 1080p picture and an even, clean voice. */
function readyTalk(name: string): { video: string; audio: string } | undefined {
  const source = find('talking-head', name);
  if (!source) return undefined;
  const video = `assets/ready/${name}.mp4`;
  const audio = `assets/ready/${name}.m4a`;
  if (!fresh(at(video), source)) {
    console.log(`Preparing ${name}...`);
    ffmpeg([
      '-i',
      source,
      '-an',
      '-vf',
      `scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,fps=${FPS},format=yuv420p`,
      '-c:v',
      'libx264',
      '-crf',
      '17',
      '-preset',
      'medium',
      '-g',
      `${FPS}`,
      at(video),
    ]);
    ffmpeg([
      '-i',
      source,
      '-vn',
      '-af',
      'highpass=f=80,afftdn=nf=-25,loudnorm=I=-16:TP=-1.5:LRA=11',
      '-c:a',
      'aac',
      '-b:a',
      '192k',
      '-ar',
      '48000',
      at(audio),
    ]);
  }
  return { video, audio };
}

const n = (value: number) => Number(value.toFixed(3));
let lane = 0;
const clip = (name: string, start: number, seconds: number, more = '') =>
  `class="clip ${name}" data-start="${n(start)}" data-duration="${n(seconds)}" data-track-index="${lane}" ${more}`;

const html: string[] = [];
const motions: object[] = [];
const captions: { start: number; end: number; text: string; on: string }[] = [];
let start = 0;

/** One timed layer, for the page and for Studio. */
function layer(track: number, markup: string) {
  lane = track;
  html.push(markup);
}

/** The pieces of a recording that fill `length` seconds, and where each recording second lands. */
function cut(screen: Screen, length: number, total: number | undefined) {
  const pieces = screen.pieces?.length ? screen.pieces : [{ from: 0 }];
  let time = 0;
  return pieces.map((piece, p) => {
    const last = p === pieces.length - 1;
    const seconds = last ? length - time : (piece.to ?? piece.from) - piece.from;
    if (seconds <= 0) problems.push(`Shot ${screen.shot}, piece ${p + 1}: no time is left for it.`);
    if (total !== undefined && piece.from + seconds > total + 0.05) {
      problems.push(
        `Shot ${screen.shot}, piece ${p + 1}: needs ${screen.footage} up to ${n(piece.from + seconds)} s, but it ends at ${n(total)} s.`,
      );
    }
    const result = { ...piece, offset: time, seconds };
    time += seconds;
    return result;
  });
}

/** A screen shot: the website, the recorder beside it if it was recorded, a pointer and covers. */
function screenShot(screen: Screen, begin: number, length: number, id: string) {
  const layout = screen.panel ? 'with-panel' : 'page-only';
  const page = readyScreen(screen.footage);
  const panel = screen.panel ? readyScreen(`${screen.footage}-panel`) : undefined;
  const total = page ? lengthOf(at(page)) : undefined;
  const pieces = cut(screen, length, total);
  const inPage: string[] = [];
  const inPanel: string[] = [];
  const over: string[] = [];
  lane = 1;
  if (page) {
    pieces.forEach(({ from, offset, seconds, note }, p) => {
      inPage.push(
        `<video id="${id}-v${p}" ${clip('', begin + offset, seconds, `data-media-start="${from}"`)} src="${page}" muted playsinline></video>`,
      );
      if (panel) {
        inPanel.push(
          `<video id="${id}-p${p}" ${clip('', begin + offset, seconds, `data-media-start="${from}"`)} src="${panel}" muted playsinline></video>`,
        );
      }
      if (note)
        over.push(
          `<p id="${id}-n${p}" ${clip('cut', begin + offset, Math.min(2.2, seconds))}>${note}</p>`,
        );
    });
  } else {
    inPage.push(
      `<div id="${id}-empty" ${clip('empty', begin, length)}><p>Placeholder for shot ${screen.shot}</p><b class="title">${screen.title}</b><code>${screen.footage}</code></div>`,
    );
  }
  if (screen.panel && !panel) {
    inPanel.push(`<div id="${id}-pempty" ${clip('empty', begin, length)}><p>Recorder</p></div>`);
  }
  // The recording's second `t` lands at this time in the video, or nowhere if it was cut.
  const place = (t: number) => {
    const piece = pieces.find(({ from, seconds }) => t >= from && t < from + seconds);
    return piece ? begin + piece.offset + t - piece.from : undefined;
  };
  for (const target of ['page', 'panel'] as const) {
    const clicks = (screen.clicks ?? [])
      .filter((c) => Boolean(c.panel) === (target === 'panel'))
      .flatMap((c) => {
        const time = place(c.at);
        return time === undefined ? [] : [{ ...c, time: n(time) }];
      });
    if (!clicks.length) continue;
    const into = target === 'panel' ? inPanel : inPage;
    lane = 3;
    into.push(
      `<div id="${id}-${target}-pointer" ${clip('pointer', begin, length, 'data-layout-allow-overlap')}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3l14 7.5-6.2 1.6L9.6 18z"/></svg></div>`,
    );
    clicks.forEach(({ time, x, y }, c) => {
      into.push(
        `<i id="${id}-${target}-ring${c}" ${clip('ring', time, Math.min(0.7, begin + length - time), `style="left:${x}%;top:${y}%"`)}></i>`,
      );
    });
    motions.push({ kind: 'pointer', id: `#${id}-${target}-pointer`, begin, clicks });
  }
  // Covers follow the recording: their times are seconds in it, so they hold through every cut.
  for (const [m, { from = 0, to = Number.POSITIVE_INFINITY, x, y, w, h, panel: onPanel }] of (
    screen.masks ?? []
  ).entries()) {
    lane = 2;
    pieces.forEach((piece, p) => {
      const a = Math.max(from, piece.from);
      const b = Math.min(to, piece.from + piece.seconds);
      if (b <= a) return;
      (onPanel ? inPanel : inPage).push(
        `<div id="${id}-m${m}-${p}" ${clip('mask', begin + piece.offset + a - piece.from, b - a, `style="left:${x}%;top:${y}%;width:${w}%;height:${h}%"`)}></div>`,
      );
    });
  }
  for (const { from = 0, to = length, x, y, scale } of screen.zooms ?? []) {
    motions.push({
      kind: 'zoom',
      id: `#${id}-zoom`,
      from: begin + from,
      to: begin + to,
      x,
      y,
      scale,
    });
  }
  // Media may not sit inside a timed element, so the boxes stay untimed and clear. Timed backs
  // behind them give the page and the panel their light and shade only while the shot is on.
  lane = 1;
  const backs = [`<div ${clip('back page', begin, length, `id="${id}-back"`)}></div>`];
  if (screen.panel)
    backs.push(`<div ${clip('back panel', begin, length, `id="${id}-pback"`)}></div>`);
  layer(
    1,
    `<div class="stage ${layout}">${backs.join('')}<div class="box page"><div class="zoom" id="${id}-zoom">${inPage.join('')}</div>${over.join('')}</div>${
      screen.panel ? `<div class="box panel">${inPanel.join('')}</div>` : ''
    }</div>`,
  );
}

/** The speaker: full frame, small in a corner, or beside a card. */
function speaker(
  part: Part,
  kind: 'full' | 'pip' | 'beside',
  begin: number,
  length: number,
  mediaStart: number,
  id: string,
) {
  const talk = part.file ? readyTalk(part.file) : undefined;
  lane = kind === 'full' ? 0 : 4;
  const box = `class="speaker ${kind}"`;
  if (talk) {
    layer(
      kind === 'full' ? 0 : 4,
      `<div ${box}><video id="${id}" ${clip('', begin, length, `data-media-start="${n(mediaStart)}"`)} src="${talk.video}" muted playsinline></video></div>`,
    );
  } else if (kind !== 'pip') {
    layer(
      kind === 'full' ? 0 : 4,
      `<div ${box}><div id="${id}" ${clip('empty talk', begin, length)}><p>Talking head, part ${part.part}</p><b class="title">${part.title}</b><code>assets/talking-head/${part.file}</code></div></div>`,
    );
  } else {
    layer(
      4,
      `<div ${box}><div id="${id}" ${clip('empty talk', begin, length)}><p>${part.part}</p></div></div>`,
    );
  }
}

/** Short groups of words, broken at full stops and commas, each at most this long. */
function group(words: { text: string; start?: number; end?: number }[], limit = 46) {
  const groups: (typeof words)[] = [[]];
  for (const word of words) {
    const current = groups.at(-1) ?? [];
    const text = [...current, word].map((w) => w.text).join(' ');
    if (current.length && text.length > limit) groups.push([word]);
    else current.push(word);
    if (/[.?!]$/.test(word.text) && current.length > 1) groups.push([]);
  }
  // A lone word reads badly: give it back to the line before when that stays short enough.
  return groups
    .filter((g) => g.length)
    .reduce<(typeof words)[]>((kept, g) => {
      const before = kept.at(-1);
      const joined = [...(before ?? []), ...g].map((w) => w.text).join(' ');
      if (before && g.length === 1 && joined.length <= limit + 14) before.push(...g);
      else kept.push(g);
      return kept;
    }, []);
}

function caption(part: Part, begin: number, length: number, id: string) {
  const say = part.say ?? '';
  const transcript = part.file && find('talking-head', `${part.file}.words`);
  const take = part.take;
  const timed: Word[] | undefined =
    transcript && take
      ? (JSON.parse(readFileSync(transcript, 'utf8')) as Word[]).filter(
          (w) => w.start >= take.from - 0.05 && w.end <= take.to + 0.05,
        )
      : undefined;
  const offset = part.take ? begin + PAD - part.take.from : 0;
  let groups: { text: string; start: number; end: number }[];
  if (timed?.length) {
    groups = group(timed).map((g) => ({
      text: g.map((w) => w.text).join(' '),
      start: offset + (g[0]?.start ?? 0),
      end: offset + (g.at(-1)?.end ?? 0),
    }));
  } else {
    const words = say.split(/\s+/).map((text) => ({ text }));
    const letters = say.length;
    let time = begin + PAD;
    const speaking = length - 2 * PAD;
    groups = group(words).map((g) => {
      const text = g.map((w) => w.text).join(' ');
      const seconds = (speaking * (text.length + 1)) / (letters + 1);
      const result = { text, start: time, end: time + seconds };
      time += seconds;
      return result;
    });
  }
  groups.forEach((g, i) => {
    const next = groups[i + 1];
    const end = Math.min(next ? next.start : g.end + 0.6, begin + length);
    const narrow = part.screens?.some((s) => s.panel) ? ' narrow' : '';
    const on =
      part.on === 'camera' && !part.beside ? 'over' : part.beside ? 'beside' : `below${narrow}`;
    captions.push({ ...g, end, on });
    layer(6, `<p id="${id}-c${i}" ${clip(`caption ${on}`, g.start, end - g.start)}>${g.text}</p>`);
  });
}

parts.forEach((part, index) => {
  const id = `p${String(index + 1).padStart(2, '0')}`;
  if (part.card) {
    layer(
      0,
      `<section id="${id}" ${clip('scene', start, part.seconds, 'style="inset:0"')} data-at="${start}">${readFileSync(at('cards', `${part.card}.html`), 'utf8')}</section>`,
    );
    start += part.seconds;
    return;
  }
  const talk = part.file ? readyTalk(part.file) : undefined;
  let length = part.seconds;
  let mediaStart = 0;
  if (talk && part.take) {
    length = part.take.to - part.take.from + 2 * PAD;
    mediaStart = part.take.from - PAD;
    if (part.take.to > lengthOf(at(talk.audio)) + 0.05)
      problems.push(`Part ${part.part}: the take ends after the file.`);
    layer(
      10,
      `<audio id="${id}-voice" src="${talk.audio}" data-start="${n(start)}" data-duration="${n(length)}" data-media-start="${n(mediaStart)}" data-track-index="10" data-volume="1"></audio>`,
    );
  } else if (talk) {
    problems.push(`Part ${part.part}: choose the take in shots.json ("take": { "from", "to" }).`);
  }

  if (part.on === 'camera') {
    if (part.beside) {
      layer(
        0,
        `<section id="${id}-card" ${clip('scene', start, length, 'style="inset:0"')} data-at="${start}">${readFileSync(at('cards', `${part.beside}.html`), 'utf8')}</section>`,
      );
      speaker(part, 'beside', start, length, mediaStart, `${id}-talk`);
    } else {
      // Cut away to a screen while the speaker goes on talking, small in the corner.
      const inserts = (part.screens ?? []).filter((s) => s.at !== undefined);
      let time = 0;
      inserts.forEach((screen, s) => {
        const from = screen.at ?? 0;
        const seconds = Math.min(screen.seconds ?? 4, length - from);
        if (from > time)
          speaker(part, 'full', start + time, from - time, mediaStart + time, `${id}-talk${s}`);
        screenShot(screen, start + from, seconds, `${id}-s${s}`);
        speaker(part, 'pip', start + from, seconds, mediaStart + from, `${id}-pip${s}`);
        time = from + seconds;
      });
      if (time < length)
        speaker(part, 'full', start + time, length - time, mediaStart + time, `${id}-talk`);
    }
  } else {
    let time = 0;
    const screens = part.screens ?? [];
    screens.forEach((screen, s) => {
      const last = s === screens.length - 1;
      const seconds = last ? length - time : (screen.seconds ?? 5);
      if (seconds <= 0.5)
        problems.push(`Part ${part.part}: the screens are longer than the voice.`);
      screenShot(screen, start + time, seconds, `${id}-s${s}`);
      time += seconds;
    });
    speaker(part, 'pip', start, length, mediaStart, `${id}-pip`);
  }
  caption(part, start, length, id);
  start += length;
});

const script = readFileSync(at('../video.md'), 'utf8');
for (const { say, title } of parts) {
  if (say && !script.includes(`"${say}"`))
    problems.push(`"${title}": the words differ from video.md.`);
}
start = n(start);

writeFileSync(
  at('index.html'),
  `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=1920, height=1080">
<title>Taughtly</title>
<script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
<style>${css}</style>
</head>
<body>
<div id="root" data-composition-id="main" data-start="0" data-duration="${start}" data-width="1920" data-height="1080">
${html.join('\n')}
</div>
<script>
const tl = gsap.timeline({ paused: true });
const enter = {
  rise: [{ opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.6, ease: 'power3.out' }],
  fade: [{ opacity: 0 }, { opacity: 1, duration: 0.5, ease: 'power2.out' }],
  wide: [{ scaleX: 0, transformOrigin: '0 0' }, { scaleX: 1, duration: 0.45, ease: 'power3.inOut' }],
  tall: [{ scaleY: 0, transformOrigin: '0 0' }, { scaleY: 1, duration: 0.3, ease: 'power2.in' }],
  dot: [{ scale: 0, transformOrigin: '50% 50%' }, { scale: 1, duration: 0.5, ease: 'back.out(2)' }],
};
for (const element of document.querySelectorAll('[data-in]')) {
  const [before, after] = enter[element.dataset.how ?? 'rise'];
  tl.fromTo(element, before, after, Number(element.closest('[data-at]').dataset.at) + Number(element.dataset.in));
}
for (const caption of document.querySelectorAll('.caption')) {
  const begin = Number(caption.dataset.start);
  tl.fromTo(caption, { opacity: 0 }, { opacity: 1, duration: 0.12, ease: 'power1.out' }, begin);
}
for (const motion of ${JSON.stringify(motions)}) {
  if (motion.kind === 'zoom') {
    const { id, from, to, x, y, scale } = motion;
    const box = document.querySelector(id).parentElement;
    const [w, h] = [box.offsetWidth, box.offsetHeight];
    // Puts the chosen point in the middle, without showing anything beyond the edge.
    const shift = (point, size) => Math.min(0, Math.max(size - size * scale, size / 2 - (point / 100) * size * scale));
    tl.to(id, { scale, x: shift(x, w), y: shift(y, h), duration: 0.9, ease: 'power2.inOut' }, from);
    tl.to(id, { scale: 1, x: 0, y: 0, duration: 0.9, ease: 'power2.inOut' }, to - 0.9);
  } else {
    // The pointer glides to each click and lands just before it. Places are turned into pixels of
    // the box it moves in, so it moves by transform.
    const { id, begin, clicks } = motion;
    const box = document.querySelector(id).parentElement;
    const px = (click) => ({ x: (click.x / 100) * box.offsetWidth, y: (click.y / 100) * box.offsetHeight });
    const [first] = clicks;
    tl.set(id, { ...px(first), opacity: 0 }, begin);
    tl.to(id, { opacity: 1, duration: 0.25 }, Math.max(begin, first.time - 0.6));
    clicks.slice(1).forEach((click, c) => {
      const gap = click.time - clicks[c].time;
      const duration = Math.min(0.7, Math.max(0.25, gap - 0.15));
      tl.to(id, { ...px(click), duration, ease: 'power2.inOut' }, click.time - duration - 0.05);
    });
  }
}
for (const ring of document.querySelectorAll('.ring')) {
  tl.fromTo(ring, { scale: 0.3, opacity: 0.9 }, { scale: 1.6, opacity: 0, duration: 0.55, ease: 'power2.out' }, Number(ring.dataset.start));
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

const missingScreens = parts
  .flatMap((p) => p.screens ?? [])
  .filter((s) => !find('screens', s.footage)).length;
const missingTalk = parts.filter((p) => p.file && !find('talking-head', p.file)).length;
console.log(
  `${Math.floor(start / 60)}:${String(Math.round(start % 60)).padStart(2, '0')} long. Missing: ${missingScreens} screens, ${missingTalk} talking-head files.`,
);
if (start >= 180) problems.push(`The video is ${start} s long. It must stay under 3 minutes.`);
for (const problem of problems) console.error(`Fix: ${problem}`);
if (problems.length) process.exitCode = 1;
