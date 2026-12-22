import { ArrowLeft02Icon, Delete02Icon } from '@hugeicons/core-free-icons';
import type { CheckFrequency, CheckSchedule } from '@taughtly/contracts';
import { Icon } from '@taughtly/shared-ui';
import type { RegisteredSkill } from '@taughtly/skill-schema';
import { type FormEvent, useRef, useState } from 'react';
import { messageOf, schedules } from './api.js';
import { Button, Field, IconButton, Lozenge, Message } from './components.js';
import { type FieldTexts, toFieldValues } from './field-values.js';
import { Table } from './library.js';
import { SchemaFields } from './run-panel.js';

const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

const frequencies: { value: CheckFrequency; label: string }[] = [
  { value: 'daily', label: 'Every day' },
  { value: 'weekdays', label: 'Every weekday (Monday to Friday)' },
  { value: 'hourly', label: 'Every hour' },
];

/** Plain words for a schedule, such as "Every weekday at 08:00 (Europe/London)". */
export function describeTiming({ frequency, time, timeZone }: CheckSchedule): string {
  if (frequency === 'hourly') return `Every hour at :${time.slice(3)} (${timeZone})`;
  return `Every ${frequency === 'weekdays' ? 'weekday' : 'day'} at ${time} (${timeZone})`;
}

/** Sets a published skill to run with fixed inputs and add each result to one work item. */
export function ScheduleForm({
  skill,
  onClose,
  onSaved,
}: {
  skill: RegisteredSkill;
  onClose: () => void;
  onSaved: (schedule: CheckSchedule) => void;
}) {
  const { title, intent, input_schema } = skill.contract;
  const formRef = useRef<HTMLFormElement>(null);
  const [inputs, setInputs] = useState<FieldTexts>({});
  const [issueKey, setIssueKey] = useState('');
  const [frequency, setFrequency] = useState<CheckFrequency>('daily');
  const [time, setTime] = useState('08:00');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [inputErrors, setInputErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    const typed = toFieldValues(input_schema, inputs);
    const problems: Record<string, string> = {};
    if (!/^[a-z][a-z0-9_]*-\d+$/i.test(issueKey.trim())) {
      problems.issueKey = 'Enter a work item key, such as SUP-12.';
    }
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) problems.time = 'Enter a time, such as 08:00.';
    setInputErrors(typed.ok ? {} : typed.errors);
    setErrors(problems);
    if (!typed.ok || Object.keys(problems).length > 0) {
      requestAnimationFrame(() =>
        formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
      );
      return;
    }
    setFailure('');
    setBusy(true);
    try {
      onSaved(
        await schedules.create({
          skillId: skill.contract.skill_id,
          inputs: typed.values,
          issueKey: issueKey.trim(),
          frequency,
          time,
          timeZone,
        }),
      );
    } catch (error) {
      setFailure(messageOf(error));
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <Button appearance="subtle" className="-ml-3" onClick={onClose}>
        <Icon icon={ArrowLeft02Icon} size={16} />
        Skill library
      </Button>
      <h1 className="mt-3 break-words text-2xl leading-7">Schedule “{title}”</h1>
      <p className="mt-2 break-words text-subtle">{intent}</p>
      <p className="mt-2 max-w-prose text-subtle">
        Taughtly runs this skill with the inputs below and adds each verified result to the work
        item as a comment from you, with its source, time and proof link. You can turn it off at any
        time.
      </p>

      <form ref={formRef} onSubmit={save} noValidate className="mt-6">
        <fieldset disabled={busy} className="space-y-5">
          <SchemaFields
            schema={input_schema}
            texts={inputs}
            errors={inputErrors}
            onChange={(name, text) => setInputs((current) => ({ ...current, [name]: text }))}
          />
          <Field
            label="Add results to work item"
            required
            hint="You must be able to edit it. In a service project we ask Jira for an internal comment."
            error={errors.issueKey}
          >
            {(control) => (
              <input
                {...control}
                value={issueKey}
                maxLength={64}
                placeholder="PROC-126"
                autoComplete="off"
                onChange={({ target }) => setIssueKey(target.value)}
              />
            )}
          </Field>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="How often" required>
              {(control) => (
                <select
                  {...control}
                  value={frequency}
                  onChange={({ target }) => setFrequency(target.value as CheckFrequency)}
                >
                  {frequencies.map(({ value, label }) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field
              label={frequency === 'hourly' ? 'Minutes past the hour' : 'Time'}
              required
              hint={`Your time zone: ${timeZone}.`}
              error={errors.time}
            >
              {(control) => (
                <input
                  {...control}
                  type="time"
                  value={time}
                  onChange={({ target }) => setTime(target.value)}
                />
              )}
            </Field>
          </div>
          {frequency === 'hourly' && (
            <p className="max-w-prose text-subtle">
              Scheduled checks share a small daily amount of cloud browser time. An hourly check
              uses most of it, and the rest of the day’s checks are skipped once it runs out.
            </p>
          )}
        </fieldset>
        {failure && (
          <div className="mt-6">
            <Message title="The check wasn’t scheduled">{failure}</Message>
          </div>
        )}
        <div className="mt-6 flex gap-2">
          <Button type="submit" appearance="primary" disabled={busy}>
            {busy ? 'Scheduling…' : 'Schedule check'}
          </Button>
          <Button appearance="subtle" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </form>
    </div>
  );
}

const cell = 'px-4 py-3 align-middle';

function LastOutcome({ schedule }: { schedule: CheckSchedule }) {
  const { last, offReason, state } = schedule;
  if (state === 'off' && offReason) return <p className="text-danger-ink">{offReason}</p>;
  if (!last) return <p className="text-subtle">Not run yet</p>;
  return (
    <p className={last.kind === 'failed' ? 'text-danger-ink' : 'text-subtle'}>
      {dateTime.format(new Date(last.at))}: {last.message}
    </p>
  );
}

/** The person's own scheduled checks, each easy to turn off or delete. */
export function ScheduleTable({
  items,
  onChanged,
  onError,
}: {
  items: CheckSchedule[];
  onChanged: (message: string) => void;
  onError: (message: string) => void;
}) {
  const [busy, setBusy] = useState('');

  async function act(schedule: CheckSchedule, action: 'on' | 'off' | 'delete') {
    setBusy(schedule.scheduleId);
    try {
      if (action === 'delete') await schedules.remove(schedule);
      else await schedules.setEnabled(schedule, action === 'on');
      onChanged(
        action === 'delete'
          ? `Deleted the scheduled check on ${schedule.issueKey}.`
          : `Turned ${action} the scheduled check on ${schedule.issueKey}.`,
      );
    } catch (error) {
      onError(messageOf(error));
    } finally {
      setBusy('');
    }
  }

  return (
    <Table label="Scheduled checks" columns={['Check', 'When', 'Status', 'Last run', 'Actions']}>
      {items.map((schedule) => {
        const { scheduleId, skillName, issueKey, inputs, state } = schedule;
        const isBusy = busy === scheduleId;
        return (
          <tr key={scheduleId}>
            <td className={`${cell} min-w-56`}>
              <p className="break-words font-medium">
                {skillName} → {issueKey}
              </p>
              <p className="mt-0.5 break-words text-subtle text-xs">
                {Object.values(inputs).join(', ') || 'No inputs'}
              </p>
            </td>
            <td className={`${cell} min-w-40 text-subtle`}>{describeTiming(schedule)}</td>
            <td className={cell}>
              <Lozenge appearance={state === 'on' ? 'success' : 'neutral'}>
                {state === 'on' ? 'On' : 'Off'}
              </Lozenge>
            </td>
            <td className={`${cell} min-w-56 max-w-md break-words text-xs`}>
              <LastOutcome schedule={schedule} />
            </td>
            <td className={cell}>
              <div className="flex justify-end gap-1">
                <Button
                  aria-label={`Turn ${state === 'on' ? 'off' : 'on'} the check on ${issueKey}`}
                  disabled={isBusy}
                  onClick={() => void act(schedule, state === 'on' ? 'off' : 'on')}
                >
                  {state === 'on' ? 'Turn off' : 'Turn on'}
                </Button>
                <IconButton
                  label={`Delete the check on ${issueKey}`}
                  disabled={isBusy}
                  onClick={() => void act(schedule, 'delete')}
                >
                  <Icon icon={Delete02Icon} size={16} />
                </IconButton>
              </div>
            </td>
          </tr>
        );
      })}
    </Table>
  );
}
