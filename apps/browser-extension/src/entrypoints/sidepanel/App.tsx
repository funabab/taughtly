import { CAPTURE_LIMITS } from '@taughtly/contracts';
import { cn } from '@taughtly/shared-ui';
import { Check, Copy, Crosshair, Pause, Play, Square, Trash2 } from 'lucide-react';
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { apiErrorCode, recorderApi, type StoredConnection } from '../../lib/api';
import { MARK_PROBLEMS, stepText, toPlainText } from '../../lib/describe';
import type { Candidate } from '../../lib/messages';
import { hasResult, mayShowResult, type Recording, toCaptureRecording } from '../../lib/recording';
import { Connect } from './Connect';
import { Button, Field, inputClass, Mark, Problem } from './parts';
import { Steps } from './Steps';
import { askForSite, command, hostOf, KEYS, saveConnection, useStored } from './state';

export function App() {
  const recording = useStored<Recording>('session', KEYS.recording);
  const candidate = useStored<Candidate>('session', KEYS.candidate);
  const connection = useStored<StoredConnection>('local', KEYS.connection);
  const consent = useStored<string>('local', KEYS.consent);
  const [connecting, setConnecting] = useState(false);

  if (recording === undefined || connection === undefined || consent === undefined) return null;

  const active =
    connection && new Date(connection.expiresAt).getTime() > Date.now() ? connection : null;
  const live = recording?.status === 'recording' || recording?.status === 'paused';

  if (!consent) return <Consent />;
  return (
    <div className="flex h-full flex-col">
      {!live && (
        <header className="flex items-center gap-2.5 border-b border-line px-4 py-2.5">
          <Mark className="size-7 shrink-0" />
          <h1 className="grow font-bold whitespace-nowrap">Taughtly Recorder</h1>
          {!connecting && (
            <Button
              tone="quiet"
              className="-mr-2 min-h-8 min-w-0 max-w-44 px-2"
              onClick={() => setConnecting(true)}
            >
              <span className="truncate">{active ? active.site : 'Connect to Jira'}</span>
            </Button>
          )}
        </header>
      )}
      {connecting && !live ? (
        <Connect connection={active} onBack={() => setConnecting(false)} />
      ) : !recording ? (
        <Ready candidate={candidate ?? null} />
      ) : live ? (
        <Live recording={recording} candidate={candidate ?? null} />
      ) : recording.status === 'sent' ? (
        <Sent recording={recording} connection={active} />
      ) : (
        <Review recording={recording} connection={active} onConnect={() => setConnecting(true)} />
      )}
    </div>
  );
}

/** Shown before anything is read. Chrome Web Store policy asks for this inside the product. */
function Consent() {
  return (
    <main className="flex h-full flex-col">
      <div className="grow space-y-5 overflow-y-auto px-5 pt-6 pb-5">
        <Mark className="size-11" />
        <h1 className="text-2xl leading-tight font-bold text-balance">
          Show a task once. Get it as written steps.
        </h1>
        <p>While you record, Taughtly notes what you do on the one site you choose:</p>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>what you click, type and select, with the names of those buttons and fields</li>
          <li>the address of each page, without search terms or other values in it</li>
          <li>results you mark</li>
        </ul>
        <p>
          <span className="covered">Passwords</span> and sign-in pages are never recorded. Card
          numbers, keys, email addresses and phone numbers are covered before a step is saved.
          Automatic covering can miss things, so check the steps before you share them.
        </p>
        <p>
          Steps stay in this browser until you press Send. Then they go to your team’s Taughtly
          workspace, where they are used to write a skill and deleted after{' '}
          {CAPTURE_LIMITS.retentionDays} days.
        </p>
      </div>
      <Footer>
        <Button
          tone="ink"
          className="w-full"
          onClick={() => browser.storage.local.set({ [KEYS.consent]: new Date().toISOString() })}
        >
          Agree and continue
        </Button>
      </Footer>
    </main>
  );
}

function Footer({ children }: { children: ReactNode }) {
  return <footer className="shrink-0 border-t border-line bg-paper p-4">{children}</footer>;
}

const CANDIDATE_HELP: Record<NonNullable<Candidate['problem']>, { title: string; help: string }> = {
  'needs-click': {
    title: 'Choose a page',
    help: 'Go to the page where the task starts, then click the Taughtly icon in the toolbar. If you can’t see it, open the puzzle-piece menu.',
  },
  unsupported: {
    title: 'This page can’t be recorded',
    help: 'Chrome keeps its own pages private. Open the website where the task starts, then click the Taughtly icon.',
  },
  insecure: {
    title: 'This site isn’t secure',
    help: 'Taughtly records only sites that use https. Open a secure page, then click the Taughtly icon.',
  },
  'sign-in': {
    title: 'Sign in first',
    help: 'Taughtly doesn’t record sign-in pages. Sign in as usual, go to the page where the task starts, then click the Taughtly icon.',
  },
};

function Ready({ candidate }: { candidate: Candidate | null }) {
  const [problem, setProblem] = useState<string | null>(null);
  const blocked = CANDIDATE_HELP[candidate?.problem ?? 'needs-click'];
  if (!candidate?.origin || candidate.problem) {
    return (
      <main className="grow px-5 pt-8">
        <h2 className="text-2xl leading-tight font-bold">{blocked.title}</h2>
        <p className="mt-3">{blocked.help}</p>
      </main>
    );
  }
  const { origin, tabId } = candidate;
  return (
    <>
      <main className="grow space-y-4 overflow-y-auto px-5 pt-8 pb-5">
        <h2 className="text-2xl leading-tight font-bold">
          Record on <span className="wrap-anywhere">{hostOf(origin)}</span>
        </h2>
        <p>Do the task as you normally would. Your steps appear here as you go.</p>
        <p className="text-ink-soft">
          Only this tab is recorded, and only on this site. Chrome may ask you to allow it. Access
          ends when you stop.
        </p>
        {problem && <Problem>{problem}</Problem>}
        <p className="text-ink-soft">Version {browser.runtime.getManifest().version}</p>
      </main>
      <Footer>
        <Button
          tone="signal"
          className="min-h-12 w-full text-lg"
          onClick={async () => {
            setProblem(null);
            if (!(await askForSite(origin))) {
              setProblem(`Recording needs your permission for ${hostOf(origin)}.`);
            } else if (!(await command({ kind: 'panel:start', tabId }))) {
              setProblem('The page changed. Click the Taughtly icon again, then start.');
            }
          }}
        >
          <span className="size-3 rounded-full bg-white" />
          Start recording
        </Button>
      </Footer>
    </>
  );
}

function liveStatus(recording: Recording): { title: string; help: string } {
  const [first = ''] = recording.origins;
  if (recording.status === 'paused') {
    return { title: 'Paused', help: 'Nothing you do is recorded until you resume.' };
  }
  if (recording.hold === 'sign-in') {
    return {
      title: 'Not recording',
      help: 'This is a sign-in page. Recording continues once you are past it.',
    };
  }
  if (recording.hold === 'other-site') {
    return { title: 'Not recording', help: `Go back to ${hostOf(first)} to continue.` };
  }
  if (recording.picking) {
    return {
      title: 'Mark the result',
      help: 'Click the value on the page that answers the task, or drag over it. Press Esc there to cancel.',
    };
  }
  return { title: 'Recording', help: hostOf(recording.page.origin) };
}

/** Scrolls to the newest step, with room below it so the top step is never cut in half. */
function showNewest(list: HTMLElement, end: HTMLElement) {
  end.style.height = '0';
  // Offsets ignore the slide-in of new steps, which would count as extra height.
  const hidden = end.offsetTop - list.clientHeight;
  if (hidden <= 0) return;
  for (const step of list.querySelectorAll('li')) {
    const room = step.offsetTop - hidden;
    if (room < 0) continue;
    // A very long step would leave a big hole, so it may be cut.
    if (room < 80) end.style.height = `${room}px`;
    break;
  }
  list.scrollTop = list.scrollHeight;
}

/** The tab in front of the person, in the window this panel belongs to. */
function useActiveTab(): number | undefined {
  const [tabId, setTabId] = useState<number>();
  useEffect(() => {
    const refresh = async () => {
      const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
      setTabId(tab?.id);
    };
    void refresh();
    browser.tabs.onActivated.addListener(refresh);
    return () => browser.tabs.onActivated.removeListener(refresh);
  }, []);
  return tabId;
}

function Live({ recording, candidate }: { recording: Recording; candidate: Candidate | null }) {
  const { title, help } = liveStatus(recording);
  const capturing = recording.status === 'recording' && !recording.hold;
  const list = useRef<HTMLElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const count = recording.events.length;

  // The heading grows and shrinks with its text, which changes how many steps fit.
  useLayoutEffect(() => {
    if (list.current && end.current) showNewest(list.current, end.current);
  }, [count, title, help, recording.mark]);

  const marked = hasResult(recording);
  // The next step is marking once an answer may be on the page, and stopping once one is marked.
  const askForMark = capturing && !marked && !recording.picking && mayShowResult(recording);

  const activeTab = useActiveTab();
  const elsewhere = activeTab !== undefined && activeTab !== recording.tabId;

  const newSite =
    recording.hold === 'other-site' &&
    candidate?.tabId === recording.tabId &&
    !candidate.problem &&
    candidate.origin &&
    !recording.origins.includes(candidate.origin)
      ? candidate.origin
      : null;

  return (
    <>
      <header
        className={cn(
          'shrink-0 px-5 py-4',
          capturing ? 'bg-signal text-white' : 'hatched border-b border-line',
        )}
      >
        <div role="status">
          <h1 className="flex items-center gap-2.5 text-xl leading-tight font-bold">
            <span
              className={cn(
                'size-3 shrink-0',
                capturing ? 'rounded-full bg-white' : 'rounded-xs bg-ink-soft',
              )}
            />
            {title}
          </h1>
          <p className="wrap-anywhere mt-1">{help}</p>
        </div>
        {recording.hold === 'other-site' && (
          <div className="mt-3">
            {newSite ? (
              <Button
                tone="ink"
                onClick={async () => {
                  if (await askForSite(newSite)) {
                    await command({ kind: 'panel:approve', tabId: recording.tabId });
                  }
                }}
              >
                Also record {hostOf(newSite)}
              </Button>
            ) : (
              <p>To record this site too, click the Taughtly icon in the toolbar.</p>
            )}
          </div>
        )}
      </header>
      <main ref={list} className="relative grow overflow-y-auto px-3 pt-3">
        {count === 0 ? (
          <p className="px-2 pt-2 text-ink-soft">Your steps will appear here.</p>
        ) : (
          <Steps events={recording.events} />
        )}
        <div ref={end} />
      </main>
      <Footer>
        {elsewhere && (
          <div
            role="alert"
            className="mb-3 space-y-2.5 border-l-4 border-signal bg-wash px-3 py-2.5"
          >
            <p>This is not the tab being recorded, so nothing you do here counts.</p>
            <Button onClick={() => command({ kind: 'panel:show-tab' })}>
              Go to the recorded tab
            </Button>
          </div>
        )}
        <MarkNews recording={recording} />
        {askForMark && !recording.mark && (
          <p className="mb-2.5">
            Is the answer on the page? Mark it, so a skill knows what to look up.
          </p>
        )}
        <Button
          tone={askForMark ? 'ink' : 'plain'}
          className={cn('mb-2 w-full', askForMark && 'min-h-12 text-lg')}
          disabled={!capturing}
          aria-pressed={recording.picking}
          onClick={() => command({ kind: 'panel:pick', on: !recording.picking })}
        >
          <Crosshair size={18} aria-hidden="true" />
          {recording.picking
            ? 'Cancel marking'
            : marked
              ? 'Mark another result'
              : 'Mark the result'}
        </Button>
        {recording.picking && (
          <Button
            tone="ink"
            className="mb-2 w-full"
            onClick={() => command({ kind: 'panel:mark-highlighted' })}
          >
            Mark the highlighted text
          </Button>
        )}
        <div className="grid grid-cols-2 gap-2">
          {recording.status === 'paused' ? (
            <Button onClick={() => command({ kind: 'panel:resume' })}>
              <Play size={18} aria-hidden="true" /> Resume
            </Button>
          ) : (
            <Button onClick={() => command({ kind: 'panel:pause' })}>
              <Pause size={18} aria-hidden="true" /> Pause
            </Button>
          )}
          <Button
            tone={askForMark ? 'plain' : 'ink'}
            onClick={() => command({ kind: 'panel:stop' })}
          >
            <Square size={15} fill="currentColor" aria-hidden="true" /> Stop
          </Button>
        </div>
      </Footer>
    </>
  );
}

/** Says what came of the last mark. A mark never ends without one of these. */
function MarkNews({ recording }: { recording: Recording }) {
  const { mark } = recording;
  if (!mark) return null;
  if (!mark.saved) {
    return (
      <div className="mb-3">
        <Problem>{MARK_PROBLEMS[mark.problem]}</Problem>
      </div>
    );
  }
  const event = recording.events.find(({ id }) => id === mark.id);
  if (event?.type !== 'result' || event.value.state !== 'text') return null;
  return (
    <div role="status" className="mb-3 flex gap-2.5 bg-wash px-3 py-2.5">
      <Check size={20} strokeWidth={2.75} aria-hidden="true" className="mt-0.5 shrink-0" />
      <p className="wrap-anywhere line-clamp-3">
        Result marked: {stepText(event).object} <strong>{event.value.text}</strong>
      </p>
    </div>
  );
}

const SEND_ERRORS: Record<string, string> = {
  UNAUTHORIZED: 'The connection to Jira has ended. Connect again, then send.',
  SECRET_FOUND:
    'Something in these steps still looks like a password or key, so nothing was saved. Hide or delete that step, then send again.',
  CONFLICT: 'These steps were already sent and have changed since. Discard them and record again.',
  PAYLOAD_TOO_LARGE: 'This recording is too large to send. Delete the steps you don’t need.',
};

function Review({
  recording,
  connection,
  onConnect,
}: {
  recording: Recording;
  connection: StoredConnection | null;
  onConnect: () => void;
}) {
  const [title, setTitle] = useState(recording.title);
  const [goal, setGoal] = useState(recording.goal);
  const [error, setError] = useState<string | null>(null);
  const [titleError, setTitleError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const titleInput = useRef<HTMLInputElement>(null);
  const marked = hasResult(recording);
  const steps = recording.events.filter((event) => event.type !== 'gap').length;

  const send = async (withoutResult = false) => {
    if (!title.trim()) {
      setTitleError('Give the task a name before you send it.');
      titleInput.current?.focus();
      return;
    }
    if (!connection) {
      void command({ kind: 'panel:describe', title, goal });
      return onConnect();
    }
    if (!marked && !withoutResult) return setConfirming(true);
    setConfirming(false);
    setBusy(true);
    setError(null);
    try {
      const { version } = browser.runtime.getManifest();
      const summary = await recorderApi(connection.token).submit(
        toCaptureRecording({ ...recording, title, goal }, version),
      );
      await command({ kind: 'panel:sent', summary });
    } catch (problem) {
      const code = apiErrorCode(problem);
      if (code === 'UNAUTHORIZED') await saveConnection(null);
      setError(
        SEND_ERRORS[code] ??
          'Taughtly could not be reached. Your steps are still here. Check your internet connection and send again.',
      );
      setBusy(false);
    }
  };

  if (steps === 0) {
    return (
      <>
        <main className="grow px-5 pt-8">
          <h2 className="text-2xl leading-tight font-bold">No steps to keep</h2>
          <p className="mt-3">Nothing was recorded, or every step was deleted.</p>
        </main>
        <Footer>
          <Button tone="ink" className="w-full" onClick={() => command({ kind: 'panel:discard' })}>
            Start again
          </Button>
        </Footer>
      </>
    );
  }

  return (
    <>
      <main className="grow space-y-5 overflow-y-auto px-5 pt-5 pb-5">
        <div>
          <h2 className="text-2xl leading-tight font-bold">Check your steps</h2>
          <p className="mt-1.5">
            Only you can see them so far. Hide or delete anything you don’t want to share.
          </p>
        </div>
        {recording.stoppedBy === 'limit' && (
          <Problem>
            Recording stopped at {CAPTURE_LIMITS.events} steps, the most one task can hold.
          </Problem>
        )}
        {recording.stoppedBy === 'tab-closed' && (
          <Problem>Recording stopped because the tab was closed.</Problem>
        )}
        {!marked && (
          <NoResult
            recording={recording}
            onLeave={() => command({ kind: 'panel:describe', title, goal })}
          />
        )}
        <Field label="Task name" error={titleError}>
          <input
            ref={titleInput}
            value={title}
            maxLength={CAPTURE_LIMITS.title}
            placeholder="Look up an order"
            aria-invalid={titleError !== null}
            className={inputClass}
            onChange={(event) => {
              setTitle(event.target.value);
              setTitleError(null);
            }}
            onBlur={() => command({ kind: 'panel:describe', title })}
          />
        </Field>
        <Field label="What should come out of it?" hint="Optional">
          <textarea
            rows={2}
            value={goal}
            maxLength={CAPTURE_LIMITS.goal}
            placeholder="The delivery date for any order number"
            className={inputClass}
            onChange={(event) => setGoal(event.target.value)}
            onBlur={() => command({ kind: 'panel:describe', goal })}
          />
        </Field>
        <section aria-label="Recorded steps" className="-mx-2">
          <Steps events={recording.events} editable />
        </section>
        <Discard />
      </main>
      <Footer>
        {error && (
          <div className="mb-3">
            <Problem>{error}</Problem>
          </div>
        )}
        {confirming && !marked && (
          <div
            role="alertdialog"
            aria-label="Send without a result"
            className="mb-3 space-y-2.5 bg-wash p-4"
          >
            <p>
              Send without a result? This recording can’t become a skill, because nothing says what
              the answer is.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button autoFocus onClick={() => setConfirming(false)}>
                Don’t send
              </Button>
              <Button tone="quiet" onClick={() => send(true)}>
                Send anyway
              </Button>
            </div>
          </div>
        )}
        <div className="flex gap-2">
          <Button
            className="shrink-0"
            onClick={async () => {
              await navigator.clipboard.writeText(toPlainText(title, goal, recording.events));
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            }}
          >
            {copied ? (
              <Check size={18} aria-hidden="true" />
            ) : (
              <Copy size={18} aria-hidden="true" />
            )}
            <span aria-live="polite">{copied ? 'Copied' : 'Copy'}</span>
          </Button>
          <Button
            tone={marked ? 'ink' : 'plain'}
            className="grow px-3"
            disabled={busy || (confirming && !marked)}
            onClick={() => send()}
          >
            {busy ? 'Sending…' : connection ? 'Send to Taughtly' : 'Connect to send'}
          </Button>
        </div>
      </Footer>
    </>
  );
}

/** Shown in review while no result is marked, with the way back to the page. */
function NoResult({ recording, onLeave }: { recording: Recording; onLeave: () => void }) {
  const [refused, setRefused] = useState(false);
  const closed = recording.stoppedBy === 'tab-closed';
  const problem = recording.mark && !recording.mark.saved ? recording.mark.problem : null;
  return (
    <section
      aria-labelledby="no-result"
      className="space-y-2.5 border-l-4 border-signal bg-wash p-4"
    >
      <h3 id="no-result" className="text-lg leading-tight font-bold">
        No result marked
      </h3>
      <p>
        These steps can’t become a skill yet, because nothing says what the answer is.{' '}
        {closed
          ? 'The tab is closed, so to mark it you need to record the task again. You can still copy the steps.'
          : 'Go back to the page and mark it. Your steps are kept.'}
      </p>
      {!closed && (
        <Button
          tone="ink"
          onClick={async () => {
            setRefused(false);
            onLeave();
            if (await askForSite(...recording.origins)) await command({ kind: 'panel:reopen' });
            else setRefused(true);
          }}
        >
          <Crosshair size={18} aria-hidden="true" /> Mark the result
        </Button>
      )}
      {refused ? (
        <p role="alert">Marking needs your permission for the site again.</p>
      ) : (
        problem && !closed && <p role="alert">{MARK_PROBLEMS[problem]}</p>
      )}
    </section>
  );
}

function Discard() {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <Button tone="quiet" className="-ml-4" onClick={() => setAsking(true)}>
        <Trash2 size={18} aria-hidden="true" />
        Discard recording
      </Button>
    );
  }
  return (
    <div role="alertdialog" aria-label="Discard recording" className="space-y-2.5 bg-wash p-4">
      <p>Discard all steps? They can’t be recovered.</p>
      <div className="flex gap-2">
        <Button tone="signal" onClick={() => command({ kind: 'panel:discard' })}>
          Discard
        </Button>
        <Button autoFocus onClick={() => setAsking(false)}>
          Keep
        </Button>
      </div>
    </div>
  );
}

function Sent({
  recording,
  connection,
}: {
  recording: Recording;
  connection: StoredConnection | null;
}) {
  const [state, setState] = useState<'sent' | 'deleting' | 'deleted' | 'failed'>('sent');
  const summary = recording.sent;
  if (!summary) return null;
  const until = new Date(summary.expiresAt).toLocaleDateString(undefined, { dateStyle: 'long' });
  return (
    <>
      <main className="grow space-y-4 px-5 pt-8">
        <h2 className="text-2xl leading-tight font-bold" role="status">
          {state === 'deleted' ? 'Deleted from Taughtly' : 'Sent to Taughtly'}
        </h2>
        {state === 'deleted' ? (
          <p>“{summary.title}” is gone from your workspace.</p>
        ) : (
          <>
            <p className="wrap-anywhere">
              <strong>{summary.title}</strong> is in your workspace. The copy in this browser has
              been removed.
            </p>
            <p>The recording is deleted from Taughtly on {until}.</p>
            {state === 'failed' && (
              <Problem>
                The recording could not be deleted from here. Open Taughtly in Jira and delete it
                there.
              </Problem>
            )}
            {connection && (
              <Button
                disabled={state === 'deleting'}
                onClick={async () => {
                  setState('deleting');
                  try {
                    await recorderApi(connection.token).delete({ captureId: summary.captureId });
                    setState('deleted');
                  } catch {
                    setState('failed');
                  }
                }}
              >
                <Trash2 size={18} aria-hidden="true" />
                {state === 'deleting' ? 'Deleting…' : 'Delete it now'}
              </Button>
            )}
          </>
        )}
      </main>
      <Footer>
        <Button tone="ink" className="w-full" onClick={() => command({ kind: 'panel:discard' })}>
          Record another task
        </Button>
      </Footer>
    </>
  );
}
