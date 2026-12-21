import { isAuthUrl, sanitizeUrl } from '@taughtly/shared-utils';
import {
  type Candidate,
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
  modeFor,
  pauseRecording,
  type Recording,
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
): Promise<ModeMessage | boolean> {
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
        const site = source.url && sanitizeUrl(source.url)?.origin;
        if (!recording || sanitizeUrl(message.url)?.origin !== site) return recording;
        const from = { ...source, url: message.url };
        return addPageEvent(recording, message.event, from, Date.now());
      });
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
    case 'panel:discard':
      await update(() => null);
      return true;
    case 'panel:pick':
      return edit((recording) =>
        recording.status === 'recording' && !recording.hold
          ? { ...recording, picking: message.on }
          : recording,
      );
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

async function flushPage(): Promise<void> {
  const recording = await read();
  if (recording?.status !== 'recording' || recording.hold) return;
  try {
    await browser.tabs.sendMessage(recording.tabId, { kind: 'flush' }, { frameId: 0 });
  } catch {
    // No page script to ask.
  }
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
  const [text, color] =
    after?.status === 'recording' && !after.hold
      ? ['REC', '#d13c08']
      : live
        ? ['II', '#4a5670']
        : ['', '#4a5670'];
  await browser.action.setBadgeText({ text });
  await browser.action.setBadgeBackgroundColor({ color });
  await browser.action.setBadgeTextColor({ color: '#ffffff' });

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
