import type { CapturedValue, CaptureEvent } from '@taughtly/contracts';
import { cn } from '@taughtly/shared-ui';
import { EyeOff, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { HIDDEN_LABEL, stepText } from '../../lib/describe';
import { Button, Field, IconButton, inputClass } from './parts';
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
    <ol className="space-y-1">
      {events.map((event) => {
        const newSite = event.page.origin !== origin;
        origin = event.page.origin;
        if (event.type !== 'gap') number++;
        return (
          <li key={event.id} className="step-in">
            {newSite && (
              <p className="wrap-anywhere pt-3 pb-1 font-semibold text-ink-soft first:pt-0">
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
      <div className="hatched flex min-h-9 items-center gap-2 rounded-md py-1 pr-1 pl-10">
        <p className="grow">{verb}</p>
        {editable && (
          <IconButton
            label={`Delete: ${verb}`}
            onClick={() => command({ kind: 'panel:delete-event', id: event.id })}
          >
            <Trash2 size={16} aria-hidden="true" />
          </IconButton>
        )}
      </div>
    );
  }

  return (
    <div className={cn('rounded-md py-2 pr-1', isResult && 'bg-wash ring-2 ring-ink ring-inset')}>
      <div className="flex items-start">
        <span className="w-10 shrink-0 pr-2 pl-1 text-right text-ink-soft tabular-nums">
          {number}
        </span>
        <div className="min-w-0 grow">
          <p className="wrap-anywhere">
            {verb} {object && <bdi className="font-bold">{object}</bdi>}
            {detail && <span className="text-ink-soft"> {detail}</span>}
          </p>
          {'value' in event && (
            <p className={cn('mt-0.5', isResult && 'text-lg font-bold')}>
              <Value value={event.value} />
            </p>
          )}
          {event.note && !editing && (
            <p className="wrap-anywhere mt-1 border-l-2 border-line-strong pl-2">{event.note}</p>
          )}
        </div>
        {editable && !editing && (
          <div className="flex shrink-0">
            {'value' in event && event.value.state === 'text' && (
              <IconButton
                label={`Hide the value in ${name}`}
                onClick={() => command({ kind: 'panel:hide-value', id: event.id })}
              >
                <EyeOff size={16} aria-hidden="true" />
              </IconButton>
            )}
            <IconButton
              label={`${isResult ? 'Name or note' : 'Note on'} ${name}`}
              onClick={() => setEditing(true)}
            >
              <Pencil size={16} aria-hidden="true" />
            </IconButton>
            <IconButton
              label={`Delete ${name}`}
              onClick={() => command({ kind: 'panel:delete-event', id: event.id })}
            >
              <Trash2 size={16} aria-hidden="true" />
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
      className="mt-2 space-y-3 pr-2 pl-10"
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
        <Button type="submit" tone="ink">
          Save
        </Button>
        <Button tone="quiet" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
