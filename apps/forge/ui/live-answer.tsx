import { invoke, router, view } from '@forge/bridge';
import { Loading03Icon, RefreshIcon } from '@hugeicons/core-free-icons';
import type { RegistryResult } from '@taughtly/contracts';
import { Icon } from '@taughtly/shared-ui';
import type { FieldValues, ObjectSchema } from '@taughtly/skill-schema';
import { type FormEvent, useCallback, useEffect, useState } from 'react';
import type { LiveAnswerResult, LiveAnswerView } from '../src/live-answers.js';
import { messageOf, RegistryRequestError } from './api.js';
import { Button, Field, Message } from './components.js';
import { type FieldTexts, toFieldValues } from './field-values.js';

/** The Confluence macro (ADR 0015): the last verified answer, and Refresh to run it again. */

const POLL_MS = 2_000;
const MAX_POLLS = 60;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

async function call<T>(name: string, payload?: Record<string, unknown>): Promise<T> {
  const result = (await invoke(name, payload)) as RegistryResult<T>;
  if (!result.ok) throw new RegistryRequestError(result.error);
  return result.data;
}

type CheckAnswer = {
  finished: boolean;
  last: LiveAnswerResult | null;
  error: { message: string; nextAction?: string } | null;
};

const hostOf = (url: string) => (URL.canParse(url) ? new URL(url).host : url);
const open = (url: string) => void router.open(url).catch(() => {});

function Answer({ last }: { last: LiveAnswerResult }) {
  return (
    <div>
      {last.outcome === 'not_found' ? (
        <p className="font-semibold">The website reported that nothing matches.</p>
      ) : (
        <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1">
          {last.fields.map(({ title, value }) => (
            <div key={title} className="contents">
              <dt className="text-subtle">{title}</dt>
              <dd className="font-semibold text-base">{value || '–'}</dd>
            </div>
          ))}
        </dl>
      )}
      <p className="mt-2 text-subtlest text-xs">
        Read from{' '}
        <button
          type="button"
          className="underline underline-offset-2 hover:text-ink"
          onClick={() => open(last.sourceUrl)}
        >
          {hostOf(last.sourceUrl)}
        </button>{' '}
        on <time dateTime={last.observedAt}>{dateTime.format(new Date(last.observedAt))}</time>
        {' · '}
        {last.proof && new Date(last.proof.expiresAt) > new Date() ? (
          <button
            type="button"
            className="underline underline-offset-2 hover:text-ink"
            onClick={() => last.proof && open(last.proof.url)}
          >
            Proof screenshot
          </button>
        ) : (
          <span>proof expired</span>
        )}
        {' · '}
        {last.versionId}
      </p>
    </div>
  );
}

export function LiveAnswerMacro() {
  const [state, setState] = useState<LiveAnswerView>();
  const [loadError, setLoadError] = useState('');
  const [runError, setRunError] = useState('');
  const [running, setRunning] = useState(false);

  const follow = useCallback(async (runId: string) => {
    setRunning(true);
    setRunError('');
    try {
      for (let poll = 0; poll < MAX_POLLS; poll++) {
        const answer = await call<CheckAnswer>('liveAnswer.check', { runId });
        if (answer.finished) {
          setState((current) =>
            current ? { ...current, last: answer.last, refreshing: null } : current,
          );
          if (answer.error) {
            setRunError([answer.error.message, answer.error.nextAction].filter(Boolean).join(' '));
          }
          return;
        }
        await wait(POLL_MS);
      }
      setRunError('The run is taking longer than usual. Reload the page later to see it.');
    } catch (error) {
      setRunError(messageOf(error));
    } finally {
      setRunning(false);
    }
  }, []);

  useEffect(() => {
    call<LiveAnswerView>('liveAnswer.read').then(
      (loaded) => {
        setState(loaded);
        // Picks up this viewer's own refresh if the page was reloaded while it ran.
        if (loaded.refreshing?.mine) void follow(loaded.refreshing.runId);
      },
      (error: unknown) => setLoadError(messageOf(error)),
    );
  }, [follow]);

  async function refresh() {
    setRunError('');
    setRunning(true);
    try {
      const { runId } = await call<{ runId: string }>('liveAnswer.refresh');
      await follow(runId);
    } catch (error) {
      setRunError(messageOf(error));
      setRunning(false);
    }
  }

  if (loadError) {
    return <Message title="Taughtly answer unavailable">{loadError}</Message>;
  }
  if (!state) {
    return <p className="p-3 text-subtlest">Loading the last answer…</p>;
  }
  const othersRefreshing = state.refreshing && !state.refreshing.mine;
  return (
    <section
      aria-label="Taughtly live answer"
      className="rounded-lg border border-line bg-surface px-4 py-3"
    >
      <header className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="font-semibold">{state.skill?.name ?? 'Taughtly skill'}</p>
          {state.skill && state.skill.inputs.length > 0 && (
            <p className="text-subtle text-xs">
              {state.skill.inputs.map(({ title, value }) => `${title}: ${value}`).join(' · ')}
            </p>
          )}
        </div>
        {!state.blocked && (
          <Button
            onClick={() => void refresh()}
            disabled={running || Boolean(othersRefreshing)}
            aria-describedby="refresh-note"
          >
            <Icon
              icon={running ? Loading03Icon : RefreshIcon}
              size={14}
              className={running ? 'animate-spin' : ''}
            />
            {running ? 'Refreshing…' : 'Refresh'}
          </Button>
        )}
      </header>
      <div className="mt-3">
        {state.last ? (
          <Answer last={state.last} />
        ) : (
          <p className="text-subtle">
            No answer yet. {state.blocked ? '' : 'Refresh runs the skill once on its website.'}
          </p>
        )}
      </div>
      {state.blocked && <p className="mt-2 text-danger-ink text-xs">{state.blocked}</p>}
      {othersRefreshing && (
        <p className="mt-2 text-subtle text-xs">
          Someone is refreshing this answer. Reload in a minute to see it.
        </p>
      )}
      {runError && (
        <p role="alert" className="mt-2 text-danger-ink text-xs">
          {runError}
        </p>
      )}
      <p id="refresh-note" className="mt-2 text-subtlest text-xs">
        Shows the last saved answer. It runs again only when someone presses Refresh.
      </p>
    </section>
  );
}

interface SkillOption {
  skillId: string;
  name: string;
  description: string;
  versionId: string;
  inputSchema: ObjectSchema;
}

/** The macro's own configuration dialog. Saves the skill and typed inputs on the macro. */
export function LiveAnswerConfig() {
  const [options, setOptions] = useState<SkillOption[]>();
  const [loadError, setLoadError] = useState('');
  const [skillId, setSkillId] = useState('');
  const [texts, setTexts] = useState<FieldTexts>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    Promise.all([call<SkillOption[]>('liveAnswer.options'), view.getContext()]).then(
      ([loaded, context]) => {
        setOptions(loaded);
        const saved = (context.extension as { config?: { skillId?: string; inputs?: FieldValues } })
          .config;
        if (saved?.skillId) {
          setSkillId(saved.skillId);
          setTexts(
            Object.fromEntries(
              Object.entries(saved.inputs ?? {}).map(([name, value]) => [name, String(value)]),
            ),
          );
        }
      },
      (error: unknown) => setLoadError(messageOf(error)),
    );
  }, []);

  const chosen = options?.find((option) => option.skillId === skillId);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!chosen) {
      setErrors({ skill: 'Choose a skill.' });
      return;
    }
    const checked = toFieldValues(chosen.inputSchema, texts);
    if (!checked.ok) {
      setErrors(checked.errors);
      return;
    }
    setSaving(true);
    await view.submit({ config: { skillId: chosen.skillId, inputs: checked.values } });
  }

  if (loadError) return <Message title="Skills didn’t load">{loadError}</Message>;
  if (!options) return <p className="p-4 text-subtlest">Loading published skills…</p>;

  return (
    <form onSubmit={(event) => void save(event)} className="flex flex-col gap-4 p-5">
      <div>
        <h1 className="font-semibold text-lg">Taughtly live answer</h1>
        <p className="mt-1 text-subtle">
          The page shows this skill’s last verified answer. It runs again only when a reader presses
          Refresh. Only published skills that read, never change, are listed.
        </p>
      </div>
      {options.length === 0 ? (
        <p className="text-subtle">
          No published read-only skills on this site yet. Publish one in the Taughtly app in Jira.
        </p>
      ) : (
        <Field label="Skill" required error={errors.skill}>
          {(control) => (
            <select
              {...control}
              value={skillId}
              onChange={({ target }) => {
                setSkillId(target.value);
                setErrors({});
              }}
            >
              <option value="">Choose a skill</option>
              {options.map((option) => (
                <option key={option.skillId} value={option.skillId}>
                  {option.name}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}
      {chosen && <p className="-mt-2 text-subtle text-xs">{chosen.description}</p>}
      {chosen &&
        Object.entries(chosen.inputSchema.properties).map(([name, field]) => (
          <Field
            key={name}
            label={field.title ?? name}
            required={chosen.inputSchema.required.includes(name)}
            error={errors[name]}
            hint="Anyone who can read this page sees this value."
          >
            {(control) => (
              <input
                {...control}
                value={texts[name] ?? ''}
                autoComplete="off"
                maxLength={2000}
                onChange={({ target }) => setTexts({ ...texts, [name]: target.value })}
              />
            )}
          </Field>
        ))}
      <div className="flex justify-end gap-2">
        <Button appearance="subtle" onClick={() => void view.close()}>
          Cancel
        </Button>
        <Button appearance="primary" type="submit" disabled={saving || !chosen}>
          Save
        </Button>
      </div>
    </form>
  );
}
