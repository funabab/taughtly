import { ArrowLeft02Icon } from '@hugeicons/core-free-icons';
import { Busy, Button, Card, Field, Icon, IconButton, inputClass } from '@taughtly/shared-ui';
import { useState } from 'react';
import { apiErrorCode, deviceName, recorderApi, type StoredConnection } from '../../lib/api';
import { Problem } from './parts';
import { saveConnection } from './state';

const PAIR_ERRORS: Record<string, string> = {
  BAD_REQUEST: 'A code has 8 letters and numbers, such as K7QM-4XRP.',
  INVALID_CODE: 'That code is wrong, already used or older than 5 minutes. Get a new one in Jira.',
  TOO_MANY_REQUESTS: 'Too many tries. Wait a minute, then enter the code again.',
};

export function Connect({
  connection,
  onBack,
}: {
  connection: StoredConnection | null;
  onBack: () => void;
}) {
  return (
    <section className="grow overflow-y-auto px-3 pb-6">
      <div className="flex items-center gap-1 px-1 py-3">
        <IconButton label="Back" onClick={onBack}>
          <Icon icon={ArrowLeft02Icon} />
        </IconButton>
        <h2 className="text-lg font-semibold tracking-[-0.02em]">Jira connection</h2>
      </div>
      <Card className="p-4">
        {connection ? <Connected connection={connection} /> : <PairForm onPaired={onBack} />}
      </Card>
    </section>
  );
}

function PairForm({ onPaired }: { onPaired: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="space-y-5"
      onSubmit={async (submit) => {
        submit.preventDefault();
        const code = String(new FormData(submit.currentTarget).get('code') ?? '');
        setBusy(true);
        setError(null);
        try {
          await saveConnection(await recorderApi().pair({ code, device: deviceName() }));
          onPaired();
        } catch (problem) {
          setError(
            PAIR_ERRORS[apiErrorCode(problem)] ??
              'Taughtly could not be reached. Check your internet connection and try again.',
          );
          setBusy(false);
        }
      }}
    >
      <p>
        In Jira, open <strong>Apps</strong>, then <strong>Taughtly</strong>, and choose{' '}
        <strong>Connect recorder</strong>. Enter the code it shows.
      </p>
      <Field label="Code from Jira" error={error}>
        <input
          name="code"
          required
          maxLength={20}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="K7QM-4XRP"
          className={`${inputClass} py-3 text-center font-mono text-2xl font-medium tracking-[0.1em] uppercase placeholder:font-normal`}
        />
      </Field>
      <Button type="submit" tone="accent" size="lg" className="w-full" disabled={busy}>
        {busy && <Busy />}
        {busy ? 'Connecting…' : 'Connect'}
      </Button>
      <p className="text-ink-soft">
        The code works once. The connection ends after 24 hours, or sooner if you end it here or in
        Jira.
      </p>
    </form>
  );
}

function Connected({ connection }: { connection: StoredConnection }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <div className="space-y-5">
      <p>
        Connected to <strong className="wrap-anywhere">{connection.site}</strong> until{' '}
        {new Date(connection.expiresAt).toLocaleString(undefined, {
          dateStyle: 'medium',
          timeStyle: 'short',
        })}
        .
      </p>
      {failed && (
        <Problem>
          This browser has forgotten the connection, but Taughtly could not be told. End it in Jira
          as well.
        </Problem>
      )}
      <Button
        className="w-full"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await recorderApi(connection.token).disconnect();
          } catch (problem) {
            if (apiErrorCode(problem) !== 'UNAUTHORIZED') {
              setFailed(true);
              setTimeout(() => void saveConnection(null), 6000);
              return;
            }
          }
          await saveConnection(null);
        }}
      >
        {busy ? 'Disconnecting…' : 'Disconnect'}
      </Button>
    </div>
  );
}
