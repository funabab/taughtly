import { ArrowLeft02Icon, Delete02Icon } from '@hugeicons/core-free-icons';
import type { LoginSummary } from '@taughtly/contracts';
import { Icon } from '@taughtly/shared-ui';
import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { messageOf, registry } from './api.js';
import { Button, ConfirmDialog, Field, IconButton, Message } from './components.js';
import { toOrigin } from './skill-draft.js';

/**
 * Logins for websites behind a sign-in (ADR 0018). Everyone sees which websites have one; only a Jira
 * site admin can store or delete one. The username and password are sent once and never shown again.
 */
export function SiteLogins({ onBack }: { onBack: () => void }) {
  const [state, setState] = useState<{ isSiteAdmin: boolean; logins: LoginSummary[] }>();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [site, setSite] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [siteError, setSiteError] = useState('');
  const [saving, setSaving] = useState(false);
  const [toDelete, setToDelete] = useState<LoginSummary>();
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      setState(await registry.logins());
    } catch (failure) {
      setError(messageOf(failure));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function save(event: FormEvent) {
    event.preventDefault();
    const origin = toOrigin(site);
    setSiteError(origin ? '' : 'Enter a public https address, such as https://portal.example.');
    if (!origin || !username || !password) return;
    setSaving(true);
    setNotice('');
    try {
      const saved = await registry.saveLogin(origin, username, password);
      setNotice(`Stored the login for ${new URL(saved.origin).host}.`);
      setSite('');
      setUsername('');
      setPassword('');
      await load();
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      // The password leaves the page's memory either way.
      setPassword('');
      setSaving(false);
    }
  }

  async function remove(login: LoginSummary) {
    setDeleting(true);
    try {
      await registry.deleteLogin(login.login_ref);
      setNotice(
        `Deleted the login for ${new URL(login.origin).host}. Skills that used it now fail.`,
      );
      await load();
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setDeleting(false);
      setToDelete(undefined);
    }
  }

  return (
    <main className="mx-auto max-w-4xl p-6">
      <Button appearance="subtle" className="-ml-3" onClick={onBack}>
        <Icon icon={ArrowLeft02Icon} size={16} />
        Skill library
      </Button>
      <h1 className="mt-3 text-2xl leading-7">Site logins</h1>
      <p className="mt-2 max-w-prose text-subtle">
        A skill can read pages behind a sign-in, such as an account area on a supplier portal. It
        signs in with a login stored here. Skills only read on these websites. Two-factor codes,
        “remember me” and sign-in through Google or other providers need a person.
      </p>

      <p role="status" className="mt-4 min-h-5 text-success-ink">
        {notice}
      </p>
      {error && (
        <div className="mb-4">
          <Message title="Something went wrong" action={<Button onClick={load}>Reload</Button>}>
            {error}
          </Message>
        </div>
      )}

      <h2 className="mt-2 text-base leading-5">Stored logins</h2>
      {state && state.logins.length === 0 && (
        <p className="mt-2 text-subtle">No logins are stored on this site.</p>
      )}
      {state && state.logins.length > 0 && (
        <ul className="mt-3 divide-y divide-line rounded-xl border border-line">
          {state.logins.map((login) => (
            <li key={login.login_ref} className="flex items-center gap-4 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{new URL(login.origin).host}</p>
                <p className="text-subtlest text-xs">
                  Stored {new Date(login.created_at).toLocaleString()} · username and password
                  hidden
                </p>
              </div>
              {state.isSiteAdmin && (
                <IconButton
                  label={`Delete the login for ${new URL(login.origin).host}`}
                  onClick={() => setToDelete(login)}
                >
                  <Icon icon={Delete02Icon} size={16} />
                </IconButton>
              )}
            </li>
          ))}
        </ul>
      )}

      {state && !state.isSiteAdmin && (
        <p className="mt-6 max-w-prose text-subtle">
          Only a Jira site admin can store or delete a login.
        </p>
      )}
      {state?.isSiteAdmin && (
        <form className="mt-8 max-w-xl space-y-4" onSubmit={(event) => void save(event)}>
          <h2 className="text-base leading-5">Store a login</h2>
          <p className="max-w-prose text-subtle">
            Storing a login for a website that has one replaces it, and its skills keep working.
            Taughtly encrypts it and only uses it inside a run to fill in the sign-in form.
          </p>
          <Field label="Website" required hint="Such as https://portal.example" error={siteError}>
            {(control) => (
              <input
                {...control}
                value={site}
                maxLength={300}
                onChange={(event) => setSite(event.target.value)}
              />
            )}
          </Field>
          <Field label="Username" required>
            {(control) => (
              <input
                {...control}
                value={username}
                maxLength={500}
                autoComplete="off"
                onChange={(event) => setUsername(event.target.value)}
              />
            )}
          </Field>
          <Field label="Password" required>
            {(control) => (
              <input
                {...control}
                type="password"
                value={password}
                maxLength={500}
                autoComplete="new-password"
                onChange={(event) => setPassword(event.target.value)}
              />
            )}
          </Field>
          <Button
            type="submit"
            appearance="primary"
            disabled={saving || !site || !username || !password}
          >
            {saving ? 'Storing…' : 'Store login'}
          </Button>
        </form>
      )}

      {toDelete && (
        <ConfirmDialog
          title={`Delete the login for ${new URL(toDelete.origin).host}?`}
          confirmLabel={deleting ? 'Deleting…' : 'Delete'}
          busy={deleting}
          onConfirm={() => void remove(toDelete)}
          onClose={() => setToDelete(undefined)}
        >
          Taughtly deletes its only copy. Skills that sign in with it stop working until an admin
          stores a login again and the skill is edited to use it.
        </ConfirmDialog>
      )}
    </main>
  );
}
