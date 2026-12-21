import {
  CAPTURE_LIMITS,
  type CaptureEvent,
  type CapturePage,
  type CaptureRecording,
  type CaptureSummary,
  captureEventSchema,
  type GapReason,
} from '@taughtly/contracts';
import { isAuthUrl, redactText, sanitizeUrl } from '@taughtly/shared-utils';

/** Why a running recording is not capturing right now. */
export type Hold = 'sign-in' | 'other-site';

/** Why marking a result saved nothing. */
export type MarkProblem =
  | 'no-text'
  | 'no-highlight'
  | 'too-much'
  | 'private'
  | 'not-recording'
  | 'unreachable'
  | 'tab-closed'
  | 'tab-moved'
  | 'full';

/** What came of the last try to mark a result. */
export type MarkOutcome = { saved: true; id: string } | { saved: false; problem: MarkProblem };

export interface Recording {
  id: string;
  status: 'recording' | 'paused' | 'review' | 'sent';
  tabId: number;
  /** Sites the person approved for this recording. */
  origins: string[];
  hold: Hold | null;
  /** Last captured page. Gaps are filed under it, so the address of an unapproved page is never kept. */
  page: CapturePage;
  startedAt: number;
  endedAt: number | null;
  events: CaptureEvent[];
  /** True while the person is choosing a result on the page. */
  picking: boolean;
  mark: MarkOutcome | null;
  /** Set when recording stopped by itself. */
  stoppedBy: 'limit' | 'tab-closed' | null;
  title: string;
  goal: string;
  sent: CaptureSummary | null;
}

/** An event as the page script reports it, before the background script checks and stamps it. */
export type PageEvent = DistributiveOmit<CaptureEvent, 'id' | 'atMs' | 'page'>;
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

export function startRecording(
  tabId: number,
  url: string,
  now: number,
  id: string,
): Recording | null {
  const page = sanitizeUrl(url);
  if (!page) return null;
  const recording: Recording = {
    id,
    status: 'recording',
    tabId,
    origins: [page.origin],
    hold: isAuthUrl(url) ? 'sign-in' : null,
    page,
    startedAt: now,
    endedAt: null,
    events: [],
    picking: false,
    mark: null,
    stoppedBy: null,
    title: '',
    goal: '',
    sent: null,
  };
  return recording.hold
    ? withGap(recording, recording.hold, now)
    : append(recording, { type: 'navigate' }, now);
}

/** What the page script should do. It stays silent unless this says `recording`. */
export function modeFor(recording: Recording | null): 'recording' | 'paused' | 'off' {
  if (recording?.status === 'recording') return 'recording';
  return recording?.status === 'paused' ? 'paused' : 'off';
}

export interface EventSource {
  tabId: number | undefined;
  frameId: number | undefined;
  url: string | undefined;
}

/**
 * Whether a page message may enter the recording. The page script applies the same rules, but the
 * background script does not rely on it.
 */
export function admits(recording: Recording, source: EventSource): boolean {
  if (recording.status !== 'recording' || recording.hold) return false;
  if (source.tabId !== recording.tabId || source.frameId !== 0 || !source.url) return false;
  const page = sanitizeUrl(source.url);
  return page !== null && recording.origins.includes(page.origin) && !isAuthUrl(source.url);
}

export function addPageEvent(
  recording: Recording,
  event: PageEvent,
  source: EventSource,
  now: number,
): Recording {
  if (!admits(recording, source)) return recording;
  const page = sanitizeUrl(source.url ?? '');
  if (!page) return recording;
  const current = samePage(page, recording.page)
    ? recording
    : append({ ...recording, page }, { type: 'navigate' }, now);
  return append(current, redactEvent(event), now);
}

type ResultEvent = Extract<CaptureEvent, { type: 'result' }>;

/** A result a skill can return. One whose value is hidden can't be checked, so it doesn't count. */
function isUsableResult(event: CaptureEvent): event is ResultEvent {
  return event.type === 'result' && event.value.state === 'text' && event.value.text !== '';
}

export function hasResult(recording: Recording): boolean {
  return recording.events.some(isUsableResult);
}

/** True once the person has done something that could have brought up the answer. */
export function mayShowResult(recording: Recording): boolean {
  const acted = recording.events.findIndex(
    ({ type }) => type !== 'navigate' && type !== 'gap' && type !== 'result',
  );
  if (acted < 0) return false;
  return recording.events
    .slice(acted)
    .some(({ type }) => type === 'click' || type === 'submit' || type === 'navigate');
}

export function markFailed(recording: Recording, problem: MarkProblem): Recording {
  // Marking stays on when another click can put it right.
  const picking =
    recording.picking && ['no-text', 'no-highlight', 'too-much', 'private'].includes(problem);
  return { ...recording, picking, mark: { saved: false, problem } };
}

/** Saves a marked result, or records why it was not saved. It never does neither. */
export function markResult(
  recording: Recording,
  event: Extract<PageEvent, { type: 'result' }>,
  source: EventSource,
  now: number,
): Recording {
  if (!admits(recording, source)) return markFailed(recording, 'not-recording');
  if (event.value.state === 'hidden') return markFailed(recording, 'private');
  if (!event.value.text.trim()) return markFailed(recording, 'no-text');

  const next = addPageEvent({ ...recording, picking: false }, event, source, now);
  const added = next.events.slice(recording.events.length).find(isUsableResult);
  if (!added) return markFailed(recording, 'not-recording');

  // Marking the same value twice is one result. Storage reorders fields, so compare them sorted.
  const content = ({ page, target, value }: ResultEvent) =>
    JSON.stringify([page, target, value].map((part) => Object.entries(part).sort()));
  const same = recording.events
    .filter(isUsableResult)
    .find((old) => content(old) === content(added));
  return same
    ? { ...recording, picking: false, mark: { saved: true, id: same.id } }
    : { ...next, mark: { saved: true, id: added.id } };
}

/** Takes a stopped recording back to its page, so a result can be marked without starting over. */
export function reopenRecording(recording: Recording, url: string, now: number): Recording {
  if (recording.status !== 'review') return recording;
  if (recording.events.length >= CAPTURE_LIMITS.events) return markFailed(recording, 'full');
  const open = changePage(
    { ...recording, status: 'recording', endedAt: null, stoppedBy: null, mark: null },
    url,
    now,
  );
  return { ...open, picking: open.status === 'recording' && !open.hold };
}

function append(recording: Recording, event: PageEvent, now: number): Recording {
  if (recording.status !== 'recording') return recording;
  const parsed = captureEventSchema.safeParse({
    ...event,
    id: crypto.randomUUID(),
    atMs: Math.max(0, now - recording.startedAt),
    page: recording.page,
  });
  if (!parsed.success) return recording;
  const events = [...recording.events, parsed.data];
  // News about a mark is old once the task goes on.
  const next = { ...recording, events, mark: null };
  return events.length < CAPTURE_LIMITS.events
    ? next
    : { ...finishRecording(next, now), stoppedBy: 'limit' };
}

/** Second redaction pass over every string the page script sent. */
function redactEvent(event: PageEvent): PageEvent {
  const clean = (value: unknown): unknown => {
    if (typeof value === 'string') return redactText(value, CAPTURE_LIMITS.text);
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, clean(item)]));
    }
    return value;
  };
  return clean(event) as PageEvent;
}

function withGap(recording: Recording, reason: GapReason, now: number): Recording {
  const last = recording.events.at(-1);
  if (last?.type === 'gap' && last.reason === reason) return recording;
  return append(recording, { type: 'gap', reason }, now);
}

/** The recorded tab moved. `url` is undefined when Chrome hides it, which means it is not approved. */
export function changePage(recording: Recording, url: string | undefined, now: number): Recording {
  if (recording.status !== 'recording' && recording.status !== 'paused') return recording;
  const page = url ? sanitizeUrl(url) : null;
  const approved = page !== null && recording.origins.includes(page.origin);
  const hold: Hold | null = !approved ? 'other-site' : isAuthUrl(url ?? '') ? 'sign-in' : null;
  // Marking stays on while an approved page loads: people press it as soon as they expect an answer.
  const mark = recording.mark?.saved ? recording.mark : null;
  const next: Recording = { ...recording, hold, mark, picking: recording.picking && !hold };
  if (recording.status === 'paused') return next;
  if (hold) return withGap(next, hold, now);
  if (!page || (samePage(page, recording.page) && !recording.hold)) return next;
  return append({ ...next, page }, { type: 'navigate' }, now);
}

function samePage(a: CapturePage, b: CapturePage): boolean {
  return a.origin === b.origin && a.path === b.path;
}

/** The page script found, or stopped finding, a visible sign-in form. */
export function setSignIn(recording: Recording, visible: boolean, now: number): Recording {
  if (recording.hold === 'other-site') return recording;
  if (visible === (recording.hold === 'sign-in')) return recording;
  const next: Recording = { ...recording, hold: visible ? 'sign-in' : null, picking: false };
  return visible && recording.status === 'recording' ? withGap(next, 'sign-in', now) : next;
}

export function pauseRecording(recording: Recording, now: number): Recording {
  if (recording.status !== 'recording') return recording;
  return { ...withGap(recording, 'paused', now), status: 'paused', picking: false };
}

export function resumeRecording(
  recording: Recording,
  url: string | undefined,
  now: number,
): Recording {
  if (recording.status !== 'paused') return recording;
  return changePage({ ...recording, status: 'recording' }, url, now);
}

export function approveOrigin(recording: Recording, url: string, now: number): Recording {
  const page = sanitizeUrl(url);
  if (!page) return recording;
  const origins = recording.origins.includes(page.origin)
    ? recording.origins
    : [...recording.origins, page.origin];
  if (origins.length > CAPTURE_LIMITS.origins) return recording;
  return changePage({ ...recording, origins }, url, now);
}

export function finishRecording(recording: Recording, now: number): Recording {
  if (recording.status !== 'recording' && recording.status !== 'paused') return recording;
  // Trailing gaps say nothing about the procedure.
  const events = [...recording.events];
  while (events.at(-1)?.type === 'gap') events.pop();
  return {
    ...recording,
    status: 'review',
    endedAt: now,
    hold: null,
    picking: false,
    mark: null,
    events,
  };
}

export function deleteEvent(recording: Recording, id: string): Recording {
  return { ...recording, events: recording.events.filter((event) => event.id !== id) };
}

/** Replaces a captured value with nothing. The original is gone, not masked in the UI. */
export function hideValue(recording: Recording, id: string): Recording {
  return {
    ...recording,
    events: recording.events.map((event) =>
      event.id === id && 'value' in event
        ? { ...event, value: { state: 'hidden', reason: 'user' } }
        : event,
    ),
  };
}

export function describeEvent(
  recording: Recording,
  id: string,
  change: { note?: string; label?: string },
): Recording {
  return {
    ...recording,
    events: recording.events.map((event) => {
      if (event.id !== id) return event;
      const next = { ...event };
      if (change.note !== undefined) {
        const note = redactText(change.note, CAPTURE_LIMITS.note);
        if (note) next.note = note;
        else delete next.note;
      }
      if (change.label !== undefined && next.type === 'result') {
        const label = redactText(change.label, CAPTURE_LIMITS.title);
        if (label) next.label = label;
        else delete next.label;
      }
      return next;
    }),
  };
}

/** The document that is sent. Built only when the person presses Send. */
export function toCaptureRecording(recording: Recording, version: string): CaptureRecording {
  const goal = redactText(recording.goal, CAPTURE_LIMITS.goal);
  // Leave out sites whose steps were all deleted in review.
  const used = new Set(recording.events.map((event) => event.page.origin));
  return {
    schemaVersion: 1,
    recordingId: recording.id,
    title: redactText(recording.title, CAPTURE_LIMITS.title),
    ...(goal && { goal }),
    startedAt: new Date(recording.startedAt).toISOString(),
    endedAt: new Date(recording.endedAt ?? recording.startedAt).toISOString(),
    origins: recording.origins.filter((origin) => used.has(origin)),
    events: recording.events,
    recorder: { version },
  };
}
