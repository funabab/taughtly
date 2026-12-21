import { CAPTURE_LIMITS, captureRecordingSchema } from '@taughtly/contracts';
import { describe, expect, test } from 'vitest';
import { toPlainText } from './describe';
import {
  addPageEvent,
  admits,
  approveOrigin,
  changePage,
  describeEvent,
  finishRecording,
  hasResult,
  hideValue,
  markResult,
  mayShowResult,
  modeFor,
  type PageEvent,
  pauseRecording,
  type Recording,
  reopenRecording,
  resumeRecording,
  setSignIn,
  startRecording,
  toCaptureRecording,
} from './recording';

const SHOP = 'https://shop.example/orders';
const source = { tabId: 7, frameId: 0, url: SHOP };
const typed: PageEvent = {
  type: 'input',
  target: { tag: 'input', role: 'textbox', name: 'Order number' },
  value: { state: 'text', text: 'A-1042' },
};

function start(url = SHOP): Recording {
  const recording = startRecording(7, url, 1000, crypto.randomUUID());
  if (!recording) throw new Error('Did not start');
  return recording;
}
const kinds = (recording: Recording) =>
  recording.events.map((event) => (event.type === 'gap' ? `gap:${event.reason}` : event.type));

describe('what may enter a recording', () => {
  test('only the main frame of the chosen tab on an approved site', () => {
    const recording = start();
    expect(admits(recording, source)).toBe(true);
    for (const change of [
      { tabId: 8 },
      { tabId: undefined },
      { frameId: 3 },
      { url: 'https://other.example/orders' },
      { url: 'http://shop.example/orders' },
      { url: 'https://shop.example/login' },
      { url: undefined },
    ]) {
      expect(addPageEvent(recording, typed, { ...source, ...change }, 1500)).toBe(recording);
    }
  });

  test('nothing while paused, held, in review or sent', () => {
    const recording = start();
    for (const blocked of [
      pauseRecording(recording, 1200),
      setSignIn(recording, true, 1200),
      changePage(recording, undefined, 1200),
      finishRecording(recording, 1200),
      { ...recording, status: 'sent' as const },
    ]) {
      expect(addPageEvent(blocked, typed, source, 1500)).toBe(blocked);
    }
  });

  test('nothing the contract does not allow', () => {
    const recording = start();
    const odd = { ...typed, cookies: 'sid=1' } as PageEvent;
    expect(addPageEvent(recording, odd, source, 1500)).toBe(recording);
  });

  test('secrets that the page script missed are covered here', () => {
    const secret = ['ghp', 'a1B2c3D4e5F6g7H8i9J0k1L2'].join('_');
    const event: PageEvent = { ...typed, value: { state: 'text', text: `key ${secret}` } };
    const next = addPageEvent(start(), event, source, 1500);
    expect(JSON.stringify(next)).not.toContain(secret);
  });
});

test('an unapproved or sign-in page leaves a gap and no address', () => {
  let recording = start();
  recording = changePage(recording, undefined, 1100);
  recording = changePage(recording, 'https://mail.example/inbox/42', 1200);
  recording = changePage(recording, 'https://shop.example/login?next=x', 1300);
  recording = changePage(recording, 'https://shop.example/basket', 1400);
  expect(kinds(recording)).toEqual(['navigate', 'gap:other-site', 'gap:sign-in', 'navigate']);
  expect(JSON.stringify(recording.events)).not.toMatch(/mail\.example|login/);
});

test('moving while paused records nothing, and resuming notes where you are', () => {
  let recording = pauseRecording(start(), 1100);
  recording = changePage(recording, 'https://shop.example/private', 1200);
  recording = changePage(recording, 'https://shop.example/basket', 1300);
  expect(kinds(recording)).toEqual(['navigate', 'gap:paused']);
  recording = resumeRecording(recording, 'https://shop.example/basket', 1400);
  expect(recording.events.at(-1)).toMatchObject({ type: 'navigate', page: { path: '/basket' } });
  expect(JSON.stringify(recording)).not.toContain('private');
});

test('a second site is recorded only after it is approved', () => {
  let recording = changePage(start(), 'https://courier.example/track', 1100);
  expect(recording.hold).toBe('other-site');
  recording = approveOrigin(recording, 'https://courier.example/track', 1200);
  expect(recording.hold).toBeNull();
  expect(recording.origins).toEqual(['https://shop.example', 'https://courier.example']);
  expect(kinds(recording)).toEqual(['navigate', 'gap:other-site', 'navigate']);
});

test('stops by itself at the limit the API accepts', () => {
  let recording = start();
  for (let i = 0; i < CAPTURE_LIMITS.events + 5; i++) {
    recording = addPageEvent(recording, typed, source, 2000 + i);
  }
  expect(recording).toMatchObject({ status: 'review', stoppedBy: 'limit' });
  expect(recording.events).toHaveLength(CAPTURE_LIMITS.events);
  expect(modeFor(recording)).toBe('off');
});

test('review edits remove data, and the result matches the contract', () => {
  let recording = addPageEvent(start(), typed, source, 1500);
  const id = recording.events[1]?.id ?? '';
  recording = describeEvent(hideValue(recording, id), id, { note: 'Ask kim@example.com' });
  recording = { ...finishRecording(pauseRecording(recording, 1600), 1700), title: 'Look up' };
  expect(JSON.stringify(recording)).not.toMatch(/A-1042|kim@/);

  const document = toCaptureRecording(recording, '0.1.0');
  expect(captureRecordingSchema.parse(document)).toEqual(document);
  expect(kinds(recording)).toEqual(['navigate', 'input']);
  expect(toPlainText('Look up', '', recording.events)).toBe(
    [
      'Look up',
      '',
      'On https://shop.example',
      '1. Open “/orders”',
      '2. Type in “Order number”: [hidden by you]',
      '   Note: Ask [email]',
    ].join('\n'),
  );
});

describe('marking a result', () => {
  const result = (value: Extract<PageEvent, { type: 'result' }>['value']) =>
    ({ type: 'result', target: { tag: 'dd', name: 'Status' }, value }) as const;
  const delivered = result({ state: 'text', text: 'Delivered' });
  const picking = () => ({ ...start(), picking: true });

  test('saves it once, however often it is marked', () => {
    const once = markResult(picking(), delivered, source, 1500);
    expect(once).toMatchObject({ picking: false, mark: { saved: true, id: once.events[1]?.id } });
    const twice = markResult({ ...once, picking: true }, delivered, source, 1600);
    expect(twice.events).toEqual(once.events);
    expect(twice.mark).toEqual(once.mark);
  });

  test('always says why nothing was saved', () => {
    const hidden = result({ state: 'hidden', reason: 'payment' });
    const empty = result({ state: 'text', text: ' ' });
    const elsewhere = { ...source, url: 'https://other.example/' };
    const broken = { ...delivered, extra: 1 } as typeof delivered;
    for (const [event, from, problem, stays] of [
      [hidden, source, 'private', true],
      [empty, source, 'no-text', true],
      [delivered, elsewhere, 'not-recording', false],
      [broken, source, 'not-recording', false],
    ] as const) {
      const next = markResult(picking(), event, from, 1500);
      expect(next).toMatchObject({ picking: stays, mark: { saved: false, problem } });
      expect(hasResult(next)).toBe(false);
    }
  });

  test('stays on while an approved page loads, and only then', () => {
    expect(changePage(picking(), 'https://shop.example/found', 1500).picking).toBe(true);
    expect(changePage(picking(), 'https://other.example/', 1500).picking).toBe(false);
    expect(changePage(picking(), 'https://shop.example/login', 1500).picking).toBe(false);
  });

  test('goes on from review with the steps kept', () => {
    const stopped = finishRecording(addPageEvent(start(), typed, source, 1500), 1600);
    const open = reopenRecording(stopped, SHOP, 9000);
    expect(open).toMatchObject({ status: 'recording', picking: true, endedAt: null });
    expect(open.events).toEqual(stopped.events);
    expect(hasResult(markResult(open, delivered, source, 9100))).toBe(true);
  });

  test('a result hidden in review no longer counts', () => {
    const saved = markResult(picking(), delivered, source, 1500);
    expect(hasResult(hideValue(saved, saved.events[1]?.id ?? ''))).toBe(false);
  });

  test('is suggested only after something was done', () => {
    const recording = addPageEvent(start(), typed, source, 1500);
    expect(mayShowResult(recording)).toBe(false);
    expect(mayShowResult(changePage(recording, 'https://shop.example/found', 1600))).toBe(true);
  });
});
