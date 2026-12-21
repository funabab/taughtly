import { isAuthUrl, sanitizeUrl } from '@taughtly/shared-utils';
import {
  type Candidate,
  type MarkAnswer,
  type ModeMessage,
  type PageMessage,
  type PanelMessage,
  SESSION_KEYS,
} from '../lib/messages';
import {
  addPageEvent,
  approveOrigin,
  changePage,
  deleteEvent,
  describeEvent,
  finishRecording,
  hideValue,
  markFailed,
  markResult,
  modeFor,
  pauseRecording,
  type Recording,
  reopenRecording,
  resumeRecording,
  setSignIn,
  startRecording,
} from '../lib/recording';

export default defineBackground(() => {
  // Recordings live in session storage: memory only, gone when the browser closes, and out of
  // reach of page scripts. The connection token sits in local storage, so close that off as well.
  void browser.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });

  browser.runtime.onStartup.addListener(() => void enqueue(releaseSites));
  browser.runtime.onInstalled.addListener(() => void enqueue(releaseSites));

  // Not setPanelBehavior: only a handled click also reveals the page's address (activeTab).
  browser.action.onClicked.addListener((tab) => {
    if (tab.id === undefined) return;
    void browser.sidePanel.open({ tabId: tab.id, windowId: tab.windowId });
    void setCandidate(tab.id, tab.url);
  });

  browser.tabs.onActivated.addListener(({ tabId }) => void refreshCandidate(tabId));

  browser.tabs.onUpdated.addListener((tabId, change, tab) => {
    if (tab.active && (change.url !== undefined || change.status !== undefined)) {
      void refreshCandidate(tabId);
    }
    // The script can miss a page that was still opening. It does nothing where it already runs.
    if (change.status === 'complete') void enqueue(() => ensureScript(tabId));
    if (change.url === undefined && change.status !== 'loading') return;
    void update(async (recording) => {
      if (recording?.tabId !== tabId) return recording;
      const next = changePage(recording, tab.url, Date.now());
      if (next.hold !== 'other-site') await inject(tabId);
      return next;
    });
  });

  browser.tabs.onCreated.addListener((tab) => {
    void update((recording) => {
      if (!recording || tab.openerTabId !== recording.tabId) return recording;
      const last = recording.events.at(-1);
      if (last?.type !== 'click' || Date.now() - recording.startedAt - last.atMs > 1500) {
        return recording;
      }
      const events = [...recording.events.slice(0, -1), { ...last, opens: 'new-tab' as const }];
      return { ...recording, events };
    });
  });

  browser.tabs.onRemoved.addListener((tabId) => {
    void update((recording) => {
      if (recording?.tabId !== tabId) return recording;
      if (recording.status === 'review') return { ...recording, stoppedBy: 'tab-closed' };
      const finished = finishRecording(recording, Date.now());
      return finished === recording ? recording : { ...finished, stoppedBy: 'tab-closed' };
    });
  });

  browser.runtime.onMessage.addListener((message: PageMessage | PanelMessage, sender, respond) => {
    if (sender.id !== browser.runtime.id) return;
    // Messages from a tab may only report; commands must come from the extension's own panel.
    const fromPanel = sender.url?.startsWith(browser.runtime.getURL('/')) ?? false;
    const work = message.kind.startsWith('panel:')
      ? fromPanel && onPanel(message as PanelMessage)
      : onPage(message as PageMessage, sender);
    if (!work) return;
    work.then(respond, () => respond(false));
    return true;
  });
});

async function onPage(
  message: PageMessage,
  sender: Browser.runtime.MessageSender,
): Promise<ModeMessage | MarkAnswer | boolean> {
  const source = { tabId: sender.tab?.id, frameId: sender.frameId, url: sender.url };
  const fromRecordedPage = (recording: Recording) =>
    source.tabId === recording.tabId && source.frameId === 0;

  switch (message.kind) {
    case 'page:hello': {
      // Queued, so a script injected while a recording starts sees that recording.
      const recording = await enqueue(read);
      return modeMessage(recording && fromRecordedPage(recording) ? recording : null);
    }
    case 'page:event':
      await update((recording) => {
        // A single-page app changes address without a new document, so the page reports its own.
        // It may only name a path: the site always comes from Chrome.
        const from = named(source, message.url);
        return recording && from
          ? addPageEvent(recording, message.event, from, Date.now())
          : recording;
      });
      return true;
    case 'page:mark': {
      let answer: MarkAnswer = { saved: false, problem: 'not-recording' };
      await update((recording) => {
        if (!recording || !fromRecordedPage(recording)) return recording;
        const from = named(source, message.url) ?? { ...source, url: undefined };
        const next = markResult(recording, message.event, from, Date.now());
        if (next.mark) answer = next.mark.saved ? { saved: true } : next.mark;
        return next;
      });
      return answer;
    }
    case 'page:mark-failed':
      await update((recording) =>
        recording && fromRecordedPage(recording)
          ? markFailed(recording, message.problem)
          : recording,
      );
      return true;
    case 'page:sign-in':
      await update((recording) =>
        recording && fromRecordedPage(recording)
          ? setSignIn(recording, message.visible, Date.now())
          : recording,
      );
      return true;
    case 'page:picked':
      await update((recording) =>
        recording && fromRecordedPage(recording) ? { ...recording, picking: false } : recording,
      );
      return true;
  }
}

/** The sender under the address the page gave, or null when that names another site. */
function named<T extends { url: string | undefined }>(source: T, url: string): T | null {
  const site = source.url && sanitizeUrl(source.url)?.origin;
  return site && sanitizeUrl(url)?.origin === site ? { ...source, url } : null;
}

async function onPanel(message: PanelMessage): Promise<boolean> {
  const edit = async (change: (recording: Recording) => Recording): Promise<boolean> => {
    await update((recording) => recording && change(recording));
    return true;
  };
  switch (message.kind) {
    case 'panel:start': {
      let started = false;
      await update(async (current) => {
        if (current && current.status !== 'sent') return current;
        const url = await approvedUrl(message.tabId);
        const recording =
          url && startRecording(message.tabId, url, Date.now(), crypto.randomUUID());
        if (!recording) return current;
        started = true;
        await inject(message.tabId);
        return recording;
      });
      return started;
    }
    case 'panel:approve': {
      let approved = false;
      await update(async (recording) => {
        if (recording?.tabId !== message.tabId) return recording;
        const url = await approvedUrl(message.tabId);
        if (!url) return recording;
        approved = true;
        await inject(message.tabId);
        return approveOrigin(recording, url, Date.now());
      });
      return approved;
    }
    case 'panel:pause':
      // The page script hands over a half-typed field first; it was typed while recording.
      await flushPage();
      return edit((recording) => pauseRecording(recording, Date.now()));
    case 'panel:resume': {
      await update(async (recording) => {
        if (!recording) return recording;
        const url = await approvedUrl(recording.tabId);
        return resumeRecording(recording, url ?? undefined, Date.now());
      });
      return true;
    }
    case 'panel:stop':
      await flushPage();
      return edit((recording) => finishRecording(recording, Date.now()));
    case 'panel:reopen': {
      let opened = false;
      await update(async (recording) => {
        if (recording?.status !== 'review') return recording;
        const url = await approvedUrl(recording.tabId).catch(() => undefined);
        if (url === undefined) return markFailed(recording, 'tab-closed');
        if (url === null) return markFailed(recording, 'tab-moved');
        const next = reopenRecording(recording, url, Date.now());
        opened = next.status === 'recording';
        if (opened) {
          await inject(recording.tabId);
          await browser.tabs.update(recording.tabId, { active: true });
        }
        return next;
      });
      return opened;
    }
    case 'panel:discard':
      await update(() => null);
      return true;
    case 'panel:pick': {
      // Hands over a half-typed field, and shows whether the page can hear us at all.
      const reached = !message.on || (await reachPage());
      if (message.on) await showRecordedTab();
      return edit((recording) => {
        if (recording.status !== 'recording' || recording.hold) return recording;
        return reached
          ? { ...recording, picking: message.on, mark: null }
          : markFailed(recording, 'unreachable');
      });
    }
    case 'panel:mark-highlighted': {
      const { tabId } = (await read()) ?? {};
      const sent =
        tabId !== undefined &&
        (await reachPage()) &&
        (await browser.tabs
          .sendMessage(tabId, { kind: 'mark-highlighted' }, { frameId: 0 })
          .then(() => true)
          .catch(() => false));
      return sent || edit((recording) => markFailed(recording, 'unreachable'));
    }
    case 'panel:show-tab':
      return showRecordedTab();
    case 'panel:delete-event':
      return edit((recording) => deleteEvent(recording, message.id));
    case 'panel:hide-value':
      return edit((recording) => hideValue(recording, message.id));
    case 'panel:describe-event':
      return edit((recording) => describeEvent(recording, message.id, message));
    case 'panel:describe':
      return edit((recording) => ({
        ...recording,
        title: message.title ?? recording.title,
        goal: message.goal ?? recording.goal,
      }));
    case 'panel:sent':
      return edit((recording) => ({
        ...recording,
        status: message.summary ? 'sent' : 'review',
        // Once sent, the server copy is the only one. Nothing stays in the browser.
        events: message.summary ? [] : recording.events,
        sent: message.summary,
      }));
  }
}

/** The tab's address, only when the person has granted access to that site. */
async function approvedUrl(tabId: number): Promise<string | null> {
  const { url } = await browser.tabs.get(tabId);
  const page = url ? sanitizeUrl(url) : null;
  if (!url || !page) return null;
  const granted = await browser.permissions.contains({ origins: [`${page.origin}/*`] });
  return granted ? url : null;
}

async function ensureScript(tabId: number): Promise<void> {
  const recording = await read();
  if (recording?.tabId !== tabId || recording.hold === 'other-site') return;
  if (modeFor(recording) !== 'off') await inject(tabId);
}

async function inject(tabId: number): Promise<void> {
  try {
    await browser.scripting.executeScript({
      target: { tabId },
      files: ['/recorder.js'],
      injectImmediately: true,
    });
  } catch {
    // The tab closed or moved to a page Chrome does not allow. The next page change decides.
  }
}

/** Asks the page for a half-typed field. False when no page script answered. */
async function flushPage(): Promise<boolean> {
  const recording = await read();
  if (recording?.status !== 'recording' || recording.hold) return false;
  try {
    await browser.tabs.sendMessage(recording.tabId, { kind: 'flush' }, { frameId: 0 });
    return true;
  } catch {
    return false;
  }
}

/** Marking only works in the recorded tab, and the same site may be open in others. */
async function showRecordedTab(): Promise<boolean> {
  const recording = await read();
  if (!recording) return false;
  const shown = await browser.tabs.update(recording.tabId, { active: true }).catch(() => null);
  return Boolean(shown);
}

async function reachPage(): Promise<boolean> {
  if (await flushPage()) return true;
  const recording = await read();
  if (!recording) return false;
  // The page may still be loading, in which case the script picks up marking when it starts.
  const tab = await browser.tabs.get(recording.tabId).catch(() => null);
  if (tab?.status === 'loading') return true;
  await inject(recording.tabId);
  return flushPage();
}

// One change at a time: page events and panel commands arrive concurrently.
let queue: Promise<unknown> = Promise.resolve();

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const result = queue.then(task, task);
  queue = result.catch(() => {});
  return result;
}

async function read(): Promise<Recording | null> {
  const stored = await browser.storage.session.get(SESSION_KEYS.recording);
  return (stored[SESSION_KEYS.recording] as Recording | undefined) ?? null;
}

function update(
  change: (recording: Recording | null) => Recording | null | Promise<Recording | null>,
): Promise<void> {
  return enqueue(async () => {
    const before = await read();
    const after = await change(before);
    if (after === before) return;
    if (after) await browser.storage.session.set({ [SESSION_KEYS.recording]: after });
    else await browser.storage.session.remove(SESSION_KEYS.recording);
    await showStatus(before, after);
  });
}

async function showStatus(before: Recording | null, after: Recording | null): Promise<void> {
  const live = after?.status === 'recording' || after?.status === 'paused';
  // Black and white swap over for a pause. Both are readable on light and dark toolbars.
  const [text, color, textColor] =
    after?.status === 'recording' && !after.hold
      ? ['REC', '#111111', '#ffffff']
      : [live ? 'II' : '', '#ffffff', '#111111'];
  await browser.action.setBadgeText({ text });
  await browser.action.setBadgeBackgroundColor({ color });
  await browser.action.setBadgeTextColor({ color: textColor });

  const tabId = after?.tabId ?? before?.tabId;
  if (tabId !== undefined) {
    // No answer means there is no page script, so nothing is being captured there.
    await browser.tabs
      .sendMessage(tabId, modeMessage(after), { frameId: 0 })
      .catch(() => undefined);
  }
  if (!live && before && modeFor(before) !== 'off') await releaseSites();
}

function modeMessage(recording: Recording | null): ModeMessage {
  return {
    kind: 'mode',
    mode: recording?.hold ? 'paused' : modeFor(recording),
    picking: recording?.picking ?? false,
  };
}

/** Gives back site access as soon as no recording needs it. */
async function releaseSites(): Promise<void> {
  const recording = await read();
  if (recording && modeFor(recording) !== 'off') return;
  const { origins = [] } = await browser.permissions.getAll();
  if (origins.length > 0) await browser.permissions.remove({ origins });
}

async function refreshCandidate(tabId: number): Promise<void> {
  try {
    const tab = await browser.tabs.get(tabId);
    await setCandidate(tabId, tab.url);
  } catch {
    // The tab closed.
  }
}

async function setCandidate(tabId: number, url: string | undefined): Promise<void> {
  const page = url ? sanitizeUrl(url) : null;
  const candidate: Candidate = {
    tabId,
    origin: page?.origin ?? null,
    problem: !url
      ? 'needs-click'
      : !page
        ? 'unsupported'
        : !isRecordable(page.origin)
          ? 'insecure'
          : isAuthUrl(url)
            ? 'sign-in'
            : null,
  };
  await browser.storage.session.set({ [SESSION_KEYS.candidate]: candidate });
}

/** Matches the optional host permissions in the manifest. */
function isRecordable(origin: string): boolean {
  const { protocol, hostname } = new URL(origin);
  const patterns: string[] = browser.runtime.getManifest().optional_host_permissions ?? [];
  return patterns.some((pattern) => {
    const [scheme, host] = pattern.split('://');
    return `${scheme}:` === protocol && (host === '*/*' || host === `${hostname}/*`);
  });
}
