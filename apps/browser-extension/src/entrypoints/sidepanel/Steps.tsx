import { Delete02Icon, PencilEdit02Icon, ViewOffSlashIcon } from '@hugeicons/core-free-icons';
import type { CapturedValue, CaptureEvent } from '@taughtly/contracts';
import { Button, cn, Field, Icon, IconButton, inputClass, TrailDot } from '@taughtly/shared-ui';
import { useState } from 'react';
import { HIDDEN_LABEL, stepText } from '../../lib/describe';
import { command, hostOf } from './state';

function Value({ value }: { value: CapturedValue }) {
  if (value.state === 'hidden') {
    return <span className="covered">{HIDDEN_LABEL[value.reason]}</span>;
  }
  if (!value.text) return <span className="text-ink-soft">Empty</span>;
  // Masked parts look covered too, so it is clear what was kept back.
  let offset = 0;
  return (
    <span className="wrap-anywhere">
      {value.text.split(/(\[(?:secret|email|phone|card number|personal id)\])/).map((part) => {
        const key = offset;
        offset += part.length;
        return /^\[.+\]$/.test(part) ? (
          <span key={key} className="covered">
            {part.slice(1, -1)}
          </span>
        ) : (
          part
        );
      })}
    </span>
  );
}

/** The steps as points on a trail, which ends in the state of the recording. */
export function Steps({
  events,
  end,
  editable,
}: {
  events: CaptureEvent[];
  end: 'live' | 'stopped';
  editable?: boolean;
}) {
  let number = 0;
  let origin = '';
  return (
    <div className="[--trail-x:1.75rem]">
      <ol>
        {events.map((event) => {
          const newSite = event.page.origin !== origin;
          origin = event.page.origin;
          if (event.type !== 'gap') number++;
          return (
            <li key={event.id} className="step-in">
              {newSite && (
                <p className="trail wrap-anywhere pt-3 pr-3 pb-1.5 pl-11 font-mono text-[0.8125rem] text-ink-soft">
                  On {hostOf(event.page.origin)}
                </p>
              )}
              <Step event={event} number={number} editable={editable ?? false} />
            </li>
          );
        })}
      </ol>
      <div className="trail mb-5 h-4">
        <TrailDot kind={end} className="top-full" />
      </div>
    </div>
  );
}

function Step({
  event,
  number,
  editable,
}: {
  event: CaptureEvent;
  number: number;
  editable: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const { verb, object, detail } = stepText(event);
  const isResult = event.type === 'result';
  const name = `step ${number}, ${verb} ${object ?? ''}`.trim();

  if (event.type === 'gap') {
    return (
      <div className="trail trail-broken flex min-h-10 items-center gap-2 py-1 pr-1 pl-11 text-ink-soft">
        <p className="grow">{verb}</p>
        {editable && (
          <IconButton
            label={`Delete: ${verb}`}
            onClick={() => command({ kind: 'panel:delete-event', id: event.id })}
          >
            <Icon icon={Delete02Icon} size={16} />
          </IconButton>
        )}
      </div>
    );
  }

  return (
    <div className={cn('trail pl-11', isResult ? 'py-1.5 pr-1.5' : 'py-2 pr-1')}>
      <span
        className={cn(
          'absolute left-0 w-5 text-right font-mono text-[0.6875rem] leading-5.5 text-ink-soft tabular-nums',
          isResult ? 'top-4' : 'top-2',
        )}
      >
        {number}
      </span>
      {isResult && (
        <span
          className="absolute top-6.5 left-(--trail-x) h-0.5 w-4 bg-accent"
          aria-hidden="true"
        />
      )}
      <TrailDot
        kind={isResult ? 'main' : 'step'}
        className={isResult ? 'top-[1.6875rem]' : 'top-4.75'}
      />
      {/* The answer stands out by its heavy frame, which hangs on the trail. */}
      <div
        className={cn(
          isResult && 'rounded-control border-2 border-accent bg-surface py-2 pr-1 pl-3',
        )}
      >
        <div className="flex items-start gap-2">
          <div className="min-w-0 grow">
            <p className="wrap-anywhere">
              {verb} {object && <bdi className="font-semibold">{object}</bdi>}
              {detail && <span className="text-ink-soft"> {detail}</span>}
            </p>
            {'value' in event && (
              <p className={cn('mt-0.5', isResult && 'text-lg font-bold tracking-[-0.01em]')}>
                <Value value={event.value} />
              </p>
            )}
            {event.note && !editing && (
              <p className="wrap-anywhere mt-1.5 rounded-chip bg-wash px-2 py-1 text-ink-soft">
                {event.note}
              </p>
            )}
          </div>
          {editable && !editing && (
            <div className="-my-1 flex shrink-0">
              {'value' in event && event.value.state === 'text' && (
                <IconButton
                  label={`Hide the value in ${name}`}
                  onClick={() => command({ kind: 'panel:hide-value', id: event.id })}
                >
                  <Icon icon={ViewOffSlashIcon} size={16} />
                </IconButton>
              )}
              <IconButton
                label={`${isResult ? 'Name or note' : 'Note on'} ${name}`}
                onClick={() => setEditing(true)}
              >
                <Icon icon={PencilEdit02Icon} size={16} />
              </IconButton>
              <IconButton
                label={`Delete ${name}`}
                onClick={() => command({ kind: 'panel:delete-event', id: event.id })}
              >
                <Icon icon={Delete02Icon} size={16} />
              </IconButton>
            </div>
          )}
        </div>
        {editing && <StepForm event={event} onDone={() => setEditing(false)} />}
      </div>
    </div>
  );
}

function StepForm({ event, onDone }: { event: CaptureEvent; onDone: () => void }) {
  const isResult = event.type === 'result';
  return (
    <form
      className="mt-3 space-y-3 pr-2 pb-1"
      onSubmit={async (submit) => {
        submit.preventDefault();
        const data = new FormData(submit.currentTarget);
        await command({
          kind: 'panel:describe-event',
          id: event.id,
          note: String(data.get('note') ?? ''),
          ...(isResult && { label: String(data.get('label') ?? '') }),
        });
        onDone();
      }}
      onKeyDown={(key) => key.key === 'Escape' && onDone()}
    >
      {isResult && (
        <Field label="Name of this result">
          <input
            name="label"
            maxLength={120}
            defaultValue={event.label ?? event.target.name ?? ''}
            placeholder="Delivery date"
            className={inputClass}
            // biome-ignore lint/a11y/noAutofocus: the person just asked to edit this
            autoFocus
          />
        </Field>
      )}
      <Field label="Note" hint="Why this step matters">
        <textarea
          name="note"
          rows={2}
          maxLength={500}
          defaultValue={event.note ?? ''}
          className={inputClass}
          // biome-ignore lint/a11y/noAutofocus: the person just asked to edit this
          autoFocus={!isResult}
        />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" tone="accent">
          Save
        </Button>
        <Button tone="quiet" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
