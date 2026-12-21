import { ArrowLeft02Icon } from '@hugeicons/core-free-icons';
import type { CaptureRecording } from '@taughtly/contracts';
import { Icon } from '@taughtly/shared-ui';
import type { CompilerQuestion } from '@taughtly/skill-compiler';
import { useId } from 'react';
import { Button } from './components.js';
import { type CheckText, describeProblems } from './recorded-draft.js';

export interface OpenCheck extends CheckText {
  id: string;
  wording: string;
  checked: boolean;
}

/** What the recording could not settle. Every point needs a tick before the skill can be tested. */
export function RecordingChecks({
  checks,
  error,
  onCheck,
  onShow,
}: {
  checks: OpenCheck[];
  error: string | undefined;
  onCheck: (check: OpenCheck, checked: boolean) => void;
  onShow: (row: number) => void;
}) {
  const id = useId();
  const left = checks.filter(({ checked }) => !checked).length;
  return (
    <section aria-labelledby={`${id}-title`} className="mt-6 rounded-xl bg-sunken p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={`${id}-title`} className="text-base leading-5">
          Check what we understood
        </h2>
        <p role="status" className="text-subtle">
          {left === 0 ? 'All checked' : `${left} left`}
        </p>
      </div>
      <p className="mt-1 max-w-prose text-subtle">
        This draft comes from your recording. Tick what is right, and change the rest below.
      </p>
      <ul className="mt-4 space-y-4">
        {checks.map((check) => (
          <li key={check.id} className="flex items-start gap-3">
            <input
              id={`${id}-${check.id}`}
              type="checkbox"
              className="mt-0.5 size-4 shrink-0 accent-brand"
              checked={check.checked}
              aria-invalid={Boolean(error) && !check.checked}
              aria-describedby={`${id}-${check.id}-detail`}
              onChange={(event) => onCheck(check, event.target.checked)}
            />
            <div className="min-w-0 flex-1">
              <label htmlFor={`${id}-${check.id}`} className="wrap-anywhere font-medium">
                {check.title}
              </label>
              <p id={`${id}-${check.id}-detail`} className="wrap-anywhere text-subtle">
                {check.detail}
              </p>
            </div>
            {check.row !== undefined && (
              <Button
                appearance="subtle"
                className="-my-1.5"
                aria-label={`Show: ${check.title}`}
                onClick={() => check.row !== undefined && onShow(check.row)}
              >
                Show
              </Button>
            )}
          </li>
        ))}
      </ul>
      {error && left > 0 && (
        <p role="alert" className="mt-4 text-danger-ink">
          {error}
        </p>
      )}
    </section>
  );
}

function Problems({ items }: { items: CheckText[] }) {
  return (
    <ul className="divide-y divide-line rounded-xl border border-line">
      {items.map(({ title, detail }, index) => (
        // The list never changes while it is shown.
        <li key={`${index}-${title}`} className="wrap-anywhere p-4">
          <p className="font-medium">{title}</p>
          <p className="mt-1 max-w-prose text-subtle">{detail}</p>
        </li>
      ))}
    </ul>
  );
}

/** Shown instead of the form when a recording cannot become a draft without guessing. */
export function RecordingProblems({
  recording,
  questions,
  onBack,
}: {
  recording: CaptureRecording;
  questions: CompilerQuestion[];
  onBack: () => void;
}) {
  const { blocking, other } = describeProblems(recording, questions);
  return (
    <div className="mx-auto max-w-3xl">
      <Button appearance="subtle" className="-ml-3" onClick={onBack}>
        <Icon icon={ArrowLeft02Icon} size={16} />
        Your recordings
      </Button>
      <h1 className="wrap-anywhere mt-3 text-2xl leading-7">
        “{recording.title}” can’t become a skill yet
      </h1>
      <p className="mt-2 mb-6 max-w-prose text-subtle">
        Nothing was saved. Record the task again with these changes.
      </p>
      <Problems items={blocking} />
      {other.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 text-base leading-5">You would also have to check</h2>
          <Problems items={other} />
        </section>
      )}
    </div>
  );
}
