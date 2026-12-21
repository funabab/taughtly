import { ArrowLeft02Icon, Delete02Icon } from '@hugeicons/core-free-icons';
import type { CaptureRecording, CaptureSummary, Pairing } from '@taughtly/contracts';
import { Icon } from '@taughtly/shared-ui';
import type { CompileResult } from '@taughtly/skill-compiler';
import { useCallback, useEffect, useState } from 'react';
import { registry } from './api.js';
import { capture } from './capture-api.js';
import { Button, ConfirmDialog, IconButton, Message } from './components.js';
import { Table } from './library.js';

const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const cell = 'px-4 py-3 align-middle';

interface Code {
  code: string;
  expiresAt: string;
}

export interface OpenedRecording {
  recording: CaptureRecording;
  compiled: CompileResult;
}

/** Connects the browser recorder to this person's workspace, and shows what it has sent. */
export function Recorder({
  onBack,
  onOpen,
}: {
  onBack: () => void;
  onOpen: (opened: OpenedRecording) => void;
}) {
  const [pairings, setPairings] = useState<Pairing[]>();
  const [captures, setCaptures] = useState<CaptureSummary[]>([]);
  const [code, setCode] = useState<Code>();
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [toDelete, setToDelete] = useState<CaptureSummary>();
  const [busy, setBusy] = useState(false);
  const [opening, setOpening] = useState<string>();

  const load = useCallback(async () => {
    const [nextPairings, nextCaptures] = await Promise.all([
      capture.pairing.list(),
      capture.capture.list(),
    ]);
    setPairings(nextPairings);
    setCaptures(nextCaptures);
    return nextPairings;
  }, []);

  useEffect(() => {
    load().catch(() => setError('The recorder list didn’t load.'));
  }, [load]);

  // People record in another tab, so a new recording should be here when they come back.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') load().catch(() => undefined);
    };
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, [load]);

  // While a code is showing, notice when the recorder has used it.
  useEffect(() => {
    if (!code) return;
    const known = new Set(pairings?.map(({ pairingId }) => pairingId));
    const timer = setInterval(async () => {
      if (Date.now() > Date.parse(code.expiresAt)) {
        setCode(undefined);
        return;
      }
      const next = await load().catch(() => []);
      if (next.some(({ pairingId }) => !known.has(pairingId))) setCode(undefined);
    }, 4000);
    return () => clearInterval(timer);
  }, [code, pairings, load]);

  async function run(action: () => Promise<unknown>, failure: string) {
    setError('');
    try {
      await action();
    } catch {
      setError(failure);
    }
  }

  async function createCode() {
    setCreating(true);
    await run(
      async () => setCode(await capture.pairing.create()),
      'Taughtly couldn’t create a code. Try again in a moment.',
    );
    setCreating(false);
  }

  async function open(captureId: string) {
    setOpening(captureId);
    await run(async () => {
      const { recording } = await capture.capture.get({ captureId });
      onOpen({ recording, compiled: await registry.compile(recording) });
    }, 'The recording didn’t open. Try again.');
    setOpening(undefined);
  }

  return (
    <main className="mx-auto max-w-4xl p-6">
      <Button appearance="subtle" className="-ml-3" onClick={onBack}>
        <Icon icon={ArrowLeft02Icon} size={16} />
        Skill library
      </Button>
      <h1 className="mt-3 text-2xl leading-7">Connect recorder</h1>
      <p className="mt-2 max-w-prose text-subtle">
        Taughtly Recorder is a Chrome extension. It writes down the steps of a task while you do it,
        and sends them here after you have checked them.
      </p>

      {error && (
        <div className="mt-4">
          <Message
            title="Something went wrong"
            action={
              <Button onClick={() => void run(load, 'The recorder list still didn’t load.')}>
                Reload
              </Button>
            }
          >
            {error}
          </Message>
        </div>
      )}

      <section className="mt-6 rounded-xl bg-sunken p-5" aria-live="polite">
        {code ? (
          <>
            <p>
              In the recorder, choose <strong>Connect to Jira</strong> and enter this code:
            </p>
            <p className="my-3 select-all font-semibold text-4xl leading-tight tracking-[0.14em] tabular-nums">
              {code.code.slice(0, 4)}-{code.code.slice(4)}
            </p>
            <p className="text-subtle">
              It works once, until{' '}
              {new Date(code.expiresAt).toLocaleTimeString(undefined, { timeStyle: 'short' })}.
              Don’t share it: whoever uses it can add recordings as you.
            </p>
          </>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="max-w-prose">
              Get a code, then enter it in the recorder. The connection lasts 24 hours.
            </p>
            <Button appearance="primary" disabled={creating} onClick={() => void createCode()}>
              {creating ? 'Getting code…' : 'Get code'}
            </Button>
          </div>
        )}
      </section>

      <section className="mt-8">
        <h2 className="mb-3 text-base leading-5">Connected recorders</h2>
        {pairings?.length ? (
          <Table label="Connected recorders" columns={['Browser', 'Connected', 'Ends', 'Actions']}>
            {pairings.map((pairing) => (
              <tr key={pairing.pairingId}>
                <td className={`${cell} font-medium`}>{pairing.device}</td>
                <td className={cell}>{dateTime.format(new Date(pairing.pairedAt))}</td>
                <td className={cell}>{dateTime.format(new Date(pairing.expiresAt))}</td>
                <td className={`${cell} text-right`}>
                  <Button
                    onClick={() =>
                      void run(async () => {
                        await capture.pairing.revoke({ pairingId: pairing.pairingId });
                        await load();
                      }, 'The recorder is still connected. Try again.')
                    }
                  >
                    Disconnect
                  </Button>
                </td>
              </tr>
            ))}
          </Table>
        ) : (
          <p className="text-subtle">{pairings ? 'None right now.' : error ? '' : 'Loading…'}</p>
        )}
      </section>

      {captures.length > 0 && (
        <section className="mt-8">
          <h2 className="text-base leading-5">Your recordings</h2>
          <p className="mt-1 mb-3 text-subtle">
            Only you can see these. Create a skill from one, then check and test it.
          </p>
          <Table label="Your recordings" columns={['Task', 'Site', 'Deleted on', 'Actions']}>
            {captures.map((item) => (
              <tr key={item.captureId}>
                <td className={`${cell} wrap-anywhere font-medium`}>{item.title}</td>
                <td className={`${cell} wrap-anywhere`}>
                  {item.origins.map((origin) => new URL(origin).host).join(', ')}
                </td>
                <td className={`${cell} whitespace-nowrap`}>
                  {dateTime.format(new Date(item.expiresAt))}
                </td>
                <td className={cell}>
                  <div className="flex justify-end gap-1">
                    <Button
                      aria-label={`Create a skill from ${item.title}`}
                      disabled={opening !== undefined}
                      onClick={() => void open(item.captureId)}
                    >
                      {opening === item.captureId ? 'Opening…' : 'Create skill'}
                    </Button>
                    <IconButton label={`Delete ${item.title}`} onClick={() => setToDelete(item)}>
                      <Icon icon={Delete02Icon} size={16} />
                    </IconButton>
                  </div>
                </td>
              </tr>
            ))}
          </Table>
        </section>
      )}

      {toDelete && (
        <ConfirmDialog
          title={`Delete “${toDelete.title}”?`}
          confirmLabel={busy ? 'Deleting…' : 'Delete'}
          busy={busy}
          onConfirm={async () => {
            setBusy(true);
            await run(async () => {
              await capture.capture.delete({ captureId: toDelete.captureId });
              await load();
            }, 'The recording wasn’t deleted. Try again.');
            setBusy(false);
            setToDelete(undefined);
          }}
          onClose={() => setToDelete(undefined)}
        >
          The recorded steps are removed now. Skills already made from them stay.
        </ConfirmDialog>
      )}
    </main>
  );
}
