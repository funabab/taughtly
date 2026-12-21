import { Delete02Icon, PencilEdit02Icon, ViewOffSlashIcon } from '@hugeicons/core-free-icons';
import type { CapturedValue, CaptureEvent } from '@taughtly/contracts';
import { Button, cn, Field, Icon, IconButton, inputClass } from '@taughtly/shared-ui';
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

export function Steps({ events, editable }: { events: CaptureEvent[]; editable?: boolean }) {
  let number = 0;
  let origin = '';
  return (
    <ol>
      {events.map((event) => {
        const newSite = event.page.origin !== origin;
        origin = event.page.origin;
        if (event.type !== 'gap') number++;
        return (
          <li key={event.id} className="step-in group">
            {newSite && (
              <p className="wrap-anywhere px-2 pt-4 pb-2 font-mono text-[0.8125rem] text-ink-soft group-first:pt-1">
                On {hostOf(event.page.origin)}
              </p>
            )}
            <Step event={event} number={number} editable={editable ?? false} />
          </li>
        );
      })}
    </ol>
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
      <div className="dotted my-1 flex min-h-10 items-center gap-2 rounded-field border border-dashed border-line-strong py-1.5 pr-1 pl-3">
        <p className="grow">
          <span className="rounded-md bg-surface box-decoration-clone px-1.5 py-0.5">{verb}</span>
        </p>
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
    <div
      className={cn(
        'relative py-2 pr-1 pl-2',
        // The rail joins each step to the next one.
        isResult
          ? 'my-1 rounded-field bg-accent-wash inset-ring inset-ring-accent'
          : 'before:absolute before:top-8.5 before:-bottom-1.5 before:left-[1.21875rem] before:w-px before:bg-line group-last:before:hidden',
      )}
    >
      <div className="flex items-start gap-2.5">
        <span
          className={cn(
            'inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full px-1 font-mono text-xs font-medium tabular-nums',
            isResult ? 'bg-accent text-on-accent' : 'bg-wash text-ink-soft',
          )}
        >
          {number}
        </span>
        <div className="min-w-0 grow pt-px">
          <p className="wrap-anywhere">
            {verb} {object && <bdi className="font-semibold">{object}</bdi>}
            {detail && <span className="text-ink-soft"> {detail}</span>}
          </p>
          {'value' in event && (
            <p className={cn('mt-0.5', isResult && 'text-lg font-semibold tracking-[-0.02em]')}>
              <Value value={event.value} />
            </p>
          )}
          {event.note && !editing && (
            <p className="wrap-anywhere mt-1.5 rounded-chip bg-wash px-2.5 py-1.5 text-ink-soft">
              {event.note}
            </p>
          )}
        </div>
        {editable && !editing && (
          <div className="-mt-1 flex shrink-0">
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
  );
}

function StepForm({ event, onDone }: { event: CaptureEvent; onDone: () => void }) {
  const isResult = event.type === 'result';
  return (
    <form
      className="mt-3 space-y-3 pr-2 pb-1 pl-8.5"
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
