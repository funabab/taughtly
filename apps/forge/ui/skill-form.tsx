import {
  Add01Icon,
  ArrowDown02Icon,
  ArrowUp02Icon,
  Delete02Icon,
} from '@hugeicons/core-free-icons';
import type { LoginSummary } from '@taughtly/contracts';
import { Icon } from '@taughtly/shared-ui';
import { MAX_ROWS, type RegisteredSkill } from '@taughtly/skill-schema';
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { messageOf, registry } from './api.js';
import { Button, Field, IconButton, Message } from './components.js';
import { describeCheck, type RecordedDraft } from './recorded-draft.js';
import { RecordingChecks } from './recording-checks.js';
import {
  type ColumnDraft,
  canUseSection,
  changeSampleDraft,
  type DraftErrors,
  emptyLocator,
  type FieldType,
  fromContract,
  type ListDraft,
  type LocatorDraft,
  type LocatorKind,
  newColumn,
  newInput,
  newList,
  newResult,
  newStep,
  SAMPLE_KEYS,
  type SkillDraft,
  type StepDraft,
  sampleDraft,
  sampleListDraft,
  toContract,
  toFieldName,
  toOrigin,
  withKept,
} from './skill-draft.js';

const typeLabels: Record<FieldType, string> = {
  string: 'Text',
  integer: 'Whole number',
  number: 'Number',
  boolean: 'Yes or no',
};
const locatorLabels: Record<LocatorKind, string> = {
  label: 'Field label',
  button: 'Button name',
  link: 'Link name',
  role: 'Element type',
  test_id: 'Test ID',
  css: 'CSS selector',
};
const roleLabels: Record<string, string> = {
  textbox: 'Text box',
  searchbox: 'Search box',
  combobox: 'List',
  spinbutton: 'Number box',
  checkbox: 'Checkbox',
  radio: 'Option',
  switch: 'Switch',
  tab: 'Tab',
  menuitem: 'Menu item',
  heading: 'Heading',
  cell: 'Table cell',
  status: 'Status message',
};
const actionLabels: Record<StepDraft['action'], string> = {
  navigate: 'Open a page',
  fill: 'Fill in a field',
  click: 'Click',
  sign_in: 'Sign in with stored login',
};
const effectLabels: Record<StepDraft['effect'], string> = {
  lookup: 'Searches or shows data',
  navigation: 'Opens another page',
  submit: 'Sends a change (needs approval)',
};

const MAX_FIELDS = 20;
const MAX_STEPS = 25;

function Options<T extends string>({ labels }: { labels: Record<T, string> }) {
  return Object.entries<string>(labels).map(([value, label]) => (
    <option key={value} value={value}>
      {label}
    </option>
  ));
}

function LocatorFields({
  label,
  value,
  error,
  required = false,
  hint,
  onChange,
}: {
  label: string;
  value: LocatorDraft;
  error?: string | undefined;
  required?: boolean;
  hint?: string;
  onChange: (value: LocatorDraft) => void;
}) {
  const { role } = value;
  return (
    <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
      <Field label="Find by">
        {(control) => (
          <select
            {...control}
            value={value.by}
            onChange={(event) => {
              const by = event.target.value as LocatorKind;
              onChange({ ...value, by, ...(by === 'role' && { role: value.role ?? 'textbox' }) });
            }}
          >
            <Options labels={locatorLabels} />
          </select>
        )}
      </Field>
      <Field label={label} required={required} error={error} {...(hint ? { hint } : {})}>
        {(control) => (
          <input
            {...control}
            value={value.text}
            maxLength={200}
            onChange={(event) => onChange({ ...value, text: event.target.value })}
          />
        )}
      </Field>
      {value.by === 'role' && role && (
        <Field label="Type">
          {(control) => (
            <select
              {...control}
              value={role}
              onChange={(event) => onChange({ ...value, role: event.target.value })}
            >
              {/* A recording can name a type that is not in our list. */}
              <Options labels={{ [role]: role, ...roleLabels }} />
            </select>
          )}
        </Field>
      )}
      {value.within !== undefined && canUseSection(value.by) && (
        <div className="sm:col-start-2">
          <Field
            label="Inside section"
            hint="Optional. The heading or name around it, if the page has several like it."
          >
            {(control) => (
              <input
                {...control}
                value={value.within}
                maxLength={200}
                onChange={(event) => onChange({ ...value, within: event.target.value })}
              />
            )}
          </Field>
        </div>
      )}
    </div>
  );
}

function Section({
  title,
  description,
  error,
  children,
}: {
  title: string;
  description: string;
  error?: string | undefined;
  children: ReactNode;
}) {
  return (
    <section className="mt-10">
      <h2 className="text-base leading-5">{title}</h2>
      <p className="mt-1 mb-3 text-subtle">{description}</p>
      {children}
      {error && (
        <p role="alert" className="mt-2 text-danger-ink text-xs">
          {error}
        </p>
      )}
    </section>
  );
}

const listStyles = 'mb-3 divide-y divide-line rounded-xl border border-line';

export function SkillForm({
  recorded,
  editing,
  onSaved,
  onCancel,
}: {
  /** A draft made from a recording, with the points the person must still check. */
  recorded?: RecordedDraft | undefined;
  /** A saved skill to change. A published one gets a new version; its current one keeps running. */
  editing?: RegisteredSkill | undefined;
  /** `examples` holds recorded values by input name. They are not part of the saved skill. */
  onSaved: (skill: RegisteredSkill, examples: Record<string, string>) => void;
  onCancel: () => void;
}) {
  // An edit starts from the pending next version if there is one, otherwise from the current one.
  const [opened] = useState(
    () => editing && fromContract(editing.nextVersion?.contract ?? editing.contract),
  );
  const prefilled = recorded?.draft ?? opened?.draft;
  const nextKey = useRef(
    prefilled
      ? 1 +
          Math.max(
            0,
            ...[prefilled.inputs, prefilled.steps, prefilled.results].flat().map(({ key }) => key),
          )
      : 1,
  );
  const formRef = useRef<HTMLFormElement>(null);
  const [draft, setDraft] = useState<SkillDraft>(
    () =>
      prefilled ?? {
        title: '',
        intent: '',
        site: '',
        otherSites: [],
        inputs: [],
        steps: [newStep(0, 'navigate')],
        results: [],
        notFound: { ...emptyLocator(), by: 'test_id' },
      },
  );
  /** Wording of each confirmed check. An edit that changes the wording needs a new confirmation. */
  const [confirmed, setConfirmed] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<DraftErrors>({});
  const [saving, setSaving] = useState(false);

  /** Stored logins on this site, for sign-in steps. Only their website and reference are shown. */
  const [logins, setLogins] = useState<LoginSummary[]>([]);
  const [loginsLoaded, setLoginsLoaded] = useState(false);
  useEffect(() => {
    registry
      .logins()
      .then(
        ({ logins }) => setLogins(logins),
        () => setLogins([]),
      )
      .finally(() => setLoginsLoaded(true));
  }, []);

  const change = (part: Partial<SkillDraft>) => setDraft((current) => ({ ...current, ...part }));

  type ListName = 'inputs' | 'steps' | 'results';
  type Item<L extends ListName> = SkillDraft[L][number];

  function changeItem<L extends ListName>(list: L, key: number, part: Partial<Item<L>>) {
    setDraft((current) => ({
      ...current,
      [list]: current[list].map((item) => (item.key === key ? { ...item, ...part } : item)),
    }));
  }

  function addItem<L extends ListName>(list: L, create: (key: number) => Item<L>) {
    const key = nextKey.current++;
    setDraft((current) => ({ ...current, [list]: [...current[list], create(key)] }));
    // The new row exists after the next render.
    requestAnimationFrame(() =>
      formRef.current?.querySelector<HTMLElement>(`[data-key="${key}"] :is(input,select)`)?.focus(),
    );
  }

  function removeItem(list: ListName, key: number) {
    setDraft((current) => ({
      ...current,
      [list]: current[list].filter((item) => item.key !== key),
      // Steps and results that used a removed input must be chosen again.
      ...(list === 'inputs' && {
        inputs: current.inputs.filter((item) => item.key !== key),
        steps: current.steps.map((step) =>
          step.inputKey === key ? { ...step, inputKey: undefined } : step,
        ),
        results: current.results.map((result) =>
          result.mustMatch === key ? { ...result, mustMatch: undefined } : result,
        ),
        list: current.list && {
          ...current.list,
          columns: current.list.columns.map((column) =>
            column.mustMatch === key ? { ...column, mustMatch: undefined } : column,
          ),
        },
      }),
    }));
  }

  /** The last list, kept while the person looks at single values, so switching back loses nothing. */
  const [parkedList, setParkedList] = useState<ListDraft>();

  function changeList(part: Partial<ListDraft>) {
    setDraft((current) => ({ ...current, list: { ...(current.list ?? newList()), ...part } }));
  }

  function changeColumn(key: number, part: Partial<ColumnDraft>) {
    setDraft((current) => ({
      ...current,
      list: current.list && {
        ...current.list,
        columns: current.list.columns.map((column) =>
          column.key === key ? { ...column, ...part } : column,
        ),
      },
    }));
  }

  function addColumn() {
    const key = nextKey.current++;
    changeList({ columns: [...(draft.list?.columns ?? []), newColumn(key)] });
    requestAnimationFrame(() =>
      formRef.current?.querySelector<HTMLElement>(`[data-key="${key}"] :is(input,select)`)?.focus(),
    );
  }

  function chooseResultKind(kind: 'values' | 'list') {
    if (kind === 'list' && !draft.list) {
      change({ list: parkedList ?? newList() });
    } else if (kind === 'values' && draft.list) {
      setParkedList(draft.list);
      change({ list: undefined });
    }
  }

  function moveStep(index: number, offset: -1 | 1) {
    setDraft((current) => {
      const steps = [...current.steps];
      const [step] = steps.splice(index, 1);
      if (step) steps.splice(index + offset, 0, step);
      return { ...current, steps };
    });
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    const built = toContract(draft);
    const unchecked = checks.some(({ checked }) => !checked);
    if (!built.ok || unchecked) {
      setErrors({
        ...(built.ok ? {} : built.errors),
        ...(unchecked && { checks: 'Check every point, or change the skill, before you test it.' }),
      });
      // The invalid marks appear after this render, so focus the first one in the next frame.
      requestAnimationFrame(() =>
        formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
      );
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      const examples = draft.inputs.flatMap(({ key, title }) => {
        const sample = recorded?.samples[key];
        return sample ? [[toFieldName(title), sample]] : [];
      });
      const saved =
        editing && opened
          ? await registry.edit(editing, withKept(built.contract, opened.kept))
          : await registry.create(built.contract);
      onSaved(saved, Object.fromEntries(examples));
    } catch (error) {
      setErrors({ form: messageOf(error) });
      setSaving(false);
    }
  }

  const { inputs, steps, results } = draft;
  const checks = (recorded?.checks ?? []).flatMap((check) => {
    const text = describeCheck(check, draft);
    if (!text) return [];
    const wording = `${text.title} ${text.detail}`;
    return [{ ...text, id: check.id, wording, checked: confirmed[check.id] === wording }];
  });
  const inputOptions = inputs.map(({ key, title }, index) => (
    <option key={key} value={key}>
      {title.trim() || `Input ${index + 1}`}
    </option>
  ));

  return (
    <form ref={formRef} onSubmit={save} noValidate className="mx-auto max-w-3xl">
      <h1 className="break-words text-2xl leading-7">
        {editing ? `Edit “${editing.contract.title}”` : 'Create skill'}
      </h1>
      <p className="mt-2 text-subtle">
        {editing?.status === 'published'
          ? `This saves a new version that only you can see. Rovo and other agents keep running ${editing.contract.version_id} until you test and publish the new one.`
          : editing
            ? 'This changes your draft. It needs a new test before you can publish it.'
            : 'This saves a draft that only you can see. Next, you test it, and then you can publish it.'}{' '}
        A skill only reads its website, unless a step sends a change. Then a person approves the
        exact change each time it runs.
      </p>
      {!recorded && !editing && (
        <>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              onClick={() => {
                setDraft(sampleDraft());
                setErrors({});
                nextKey.current = SAMPLE_KEYS;
              }}
            >
              Fill in a sample skill
            </Button>
            <Button
              onClick={() => {
                setDraft(sampleListDraft());
                setErrors({});
                nextKey.current = SAMPLE_KEYS;
              }}
            >
              Fill in a sample list skill
            </Button>
            <Button
              onClick={() => {
                setDraft(changeSampleDraft());
                setErrors({});
                nextKey.current = SAMPLE_KEYS;
              }}
            >
              Fill in a sample that sends a change
            </Button>
          </div>
          <p className="mt-1 text-subtlest text-xs">
            Uses Northwind Supply, a made-up supplier website. The first looks up one order, the
            second lists the orders with one delivery status, and the third asks for a delivery
            update, which needs your approval. Replaces what you have entered.
          </p>
        </>
      )}
      {checks.length > 0 && (
        <RecordingChecks
          checks={checks}
          error={errors.checks}
          onCheck={({ id, wording }, checked) =>
            setConfirmed((current) => ({ ...current, [id]: checked ? wording : '' }))
          }
          onShow={(row) => {
            const target = formRef.current?.querySelector<HTMLElement>(
              `[data-key="${row}"] :is(input,select)`,
            );
            target?.focus({ preventScroll: true });
            target?.closest('li')?.scrollIntoView({ block: 'center' });
          }}
        />
      )}

      <div className="mt-6 space-y-5">
        <Field
          label="Name"
          required
          hint="Start with a verb, such as “Check supplier order status”."
          error={errors.title}
        >
          {(control) => (
            <input
              {...control}
              value={draft.title}
              maxLength={80}
              onChange={(event) => change({ title: event.target.value })}
            />
          )}
        </Field>
        <Field
          label="Purpose"
          required
          hint="Say when to use the skill and what it returns. Agents match requests against this text."
          error={errors.intent}
        >
          {(control) => (
            <textarea
              {...control}
              rows={3}
              value={draft.intent}
              maxLength={500}
              onChange={(event) => change({ intent: event.target.value })}
            />
          )}
        </Field>
        <Field
          label="Website"
          required
          hint="A public https website. If it needs a sign-in, add a “Sign in with stored login” step. The skill can’t leave this site, and changes nothing on it unless a step sends a change."
          error={errors.site}
        >
          {(control) => (
            <input
              {...control}
              type="url"
              value={draft.site}
              maxLength={300}
              placeholder="https://"
              onChange={(event) => change({ site: event.target.value })}
            />
          )}
        </Field>
        {draft.otherSites.length > 0 && (
          <p className="text-subtle">
            From your recording, the skill may also open{' '}
            {draft.otherSites.map((site) => new URL(site).host).join(', ')}.
          </p>
        )}
      </div>

      <Section title="Inputs" description="Values that change each time, such as an order number.">
        {inputs.length > 0 && (
          <ul className={listStyles}>
            {inputs.map(({ key, title, type, required, choices }, index) => (
              <li key={key} data-key={key} className="flex flex-wrap items-start gap-4 p-4">
                <div className="min-w-48 flex-1">
                  <Field label="Label" required error={errors[`input-${key}`]}>
                    {(control) => (
                      <input
                        {...control}
                        value={title}
                        maxLength={60}
                        onChange={(event) =>
                          changeItem('inputs', key, { title: event.target.value })
                        }
                      />
                    )}
                  </Field>
                </div>
                <div className="w-36">
                  <Field label="Type">
                    {(control) => (
                      <select
                        {...control}
                        value={type}
                        onChange={(event) =>
                          changeItem('inputs', key, { type: event.target.value as FieldType })
                        }
                      >
                        <Options labels={typeLabels} />
                      </select>
                    )}
                  </Field>
                </div>
                <RequiredCheckbox
                  checked={required}
                  onChange={(value) => changeItem('inputs', key, { required: value })}
                />
                <IconButton
                  className="mt-5"
                  label={`Remove input ${title || index + 1}`}
                  onClick={() => removeItem('inputs', key)}
                >
                  <Icon icon={Delete02Icon} size={16} />
                </IconButton>
                {type === 'string' && (
                  <div className="basis-full">
                    <Field
                      label="Allowed values"
                      hint="Optional. Separate them with commas, such as the options of a list on the page. People and agents can then only choose one of them."
                      error={errors[`input-${key}-choices`]}
                    >
                      {(control) => (
                        <input
                          {...control}
                          value={choices}
                          maxLength={2000}
                          onChange={(event) =>
                            changeItem('inputs', key, { choices: event.target.value })
                          }
                        />
                      )}
                    </Field>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        <Button disabled={inputs.length >= MAX_FIELDS} onClick={() => addItem('inputs', newInput)}>
          <Icon icon={Add01Icon} size={16} />
          Add input
        </Button>
      </Section>

      <Section
        title="Steps"
        description="What to do on the website, in order."
        error={errors.steps}
      >
        <ol className={listStyles}>
          {steps.map((step, index) => (
            <li key={step.key} data-key={step.key} className="flex gap-4 p-4">
              <span
                aria-hidden="true"
                className="mt-6 flex size-6 shrink-0 items-center justify-center rounded-full bg-neutral font-semibold text-xs"
              >
                {index + 1}
              </span>
              <div className="min-w-0 flex-1 space-y-4">
                <div className="flex items-start gap-1">
                  <div className="mr-3 min-w-0 flex-1 sm:max-w-60">
                    <Field label={`Step ${index + 1}`}>
                      {(control) => (
                        <select
                          {...control}
                          value={step.action}
                          onChange={(event) =>
                            changeItem(
                              'steps',
                              step.key,
                              withLogin(
                                newStep(step.key, event.target.value as StepDraft['action']),
                                logins,
                                draft.site,
                              ),
                            )
                          }
                        >
                          <Options labels={actionLabels} />
                        </select>
                      )}
                    </Field>
                  </div>
                  <IconButton
                    className="mt-5 ml-auto"
                    label={`Move step ${index + 1} up`}
                    disabled={index === 0}
                    onClick={() => moveStep(index, -1)}
                  >
                    <Icon icon={ArrowUp02Icon} size={16} />
                  </IconButton>
                  <IconButton
                    className="mt-5"
                    label={`Move step ${index + 1} down`}
                    disabled={index === steps.length - 1}
                    onClick={() => moveStep(index, 1)}
                  >
                    <Icon icon={ArrowDown02Icon} size={16} />
                  </IconButton>
                  <IconButton
                    className="mt-5"
                    label={`Remove step ${index + 1}`}
                    disabled={steps.length === 1}
                    onClick={() => removeItem('steps', step.key)}
                  >
                    <Icon icon={Delete02Icon} size={16} />
                  </IconButton>
                </div>
                <StepFields
                  step={step}
                  logins={logins}
                  loginsLoaded={loginsLoaded}
                  errors={errors}
                  inputOptions={inputOptions}
                  onChange={(part) => changeItem('steps', step.key, part)}
                />
              </div>
            </li>
          ))}
        </ol>
        <Button
          disabled={steps.length >= MAX_STEPS}
          onClick={() => addItem('steps', (key) => newStep(key, 'fill'))}
        >
          <Icon icon={Add01Icon} size={16} />
          Add step
        </Button>
      </Section>

      <Section
        title="Results"
        description="What to read from the page after the last step. A run only succeeds when every required result is there."
        error={errors.results}
      >
        <fieldset className="mb-4">
          <legend className="sr-only">What the page shows</legend>
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            {(
              [
                ['values', 'Single values, such as one order’s status'],
                ['list', 'A table or list of rows, such as all delayed orders'],
              ] as const
            ).map(([kind, text]) => (
              <label key={kind} className="flex items-center gap-2">
                <input
                  type="radio"
                  name="result-kind"
                  className="size-4 accent-brand"
                  checked={(kind === 'list') === Boolean(draft.list)}
                  onChange={() => chooseResultKind(kind)}
                />
                {text}
              </label>
            ))}
          </div>
        </fieldset>
        {draft.list ? (
          <ListFields
            list={draft.list}
            errors={errors}
            inputOptions={inputOptions}
            hasInputs={inputs.length > 0}
            onChange={changeList}
            onChangeColumn={changeColumn}
            onAddColumn={addColumn}
            onRemoveColumn={(key) =>
              changeList({ columns: draft.list?.columns.filter((c) => c.key !== key) ?? [] })
            }
          />
        ) : (
          <>
            {results.length > 0 && (
              <ul className={listStyles}>
                {results.map(({ key, title, type, required, locator, mustMatch }, index) => (
                  <li key={key} data-key={key} className="space-y-4 p-4">
                    <div className="flex flex-wrap items-start gap-4">
                      <div className="min-w-48 flex-1">
                        <Field label="Label" required error={errors[`result-${key}`]}>
                          {(control) => (
                            <input
                              {...control}
                              value={title}
                              maxLength={60}
                              onChange={(event) =>
                                changeItem('results', key, { title: event.target.value })
                              }
                            />
                          )}
                        </Field>
                      </div>
                      <div className="w-36">
                        <Field label="Type">
                          {(control) => (
                            <select
                              {...control}
                              value={type}
                              onChange={(event) =>
                                changeItem('results', key, {
                                  type: event.target.value as FieldType,
                                })
                              }
                            >
                              <Options labels={typeLabels} />
                            </select>
                          )}
                        </Field>
                      </div>
                      <RequiredCheckbox
                        checked={required}
                        onChange={(value) => changeItem('results', key, { required: value })}
                      />
                      <IconButton
                        className="mt-5"
                        label={`Remove result ${title || index + 1}`}
                        onClick={() => removeItem('results', key)}
                      >
                        <Icon icon={Delete02Icon} size={16} />
                      </IconButton>
                    </div>
                    <LocatorFields
                      label="Where it appears"
                      required
                      value={locator}
                      error={errors[`result-${key}-locator`]}
                      onChange={(value) => changeItem('results', key, { locator: value })}
                    />
                    {inputs.length > 0 && (
                      <div className="sm:max-w-60">
                        <Field
                          label="Must equal"
                          hint="Proves that the page shows the record you asked for."
                        >
                          {(control) => (
                            <select
                              {...control}
                              value={mustMatch ?? ''}
                              onChange={({ target }) =>
                                changeItem('results', key, {
                                  mustMatch: target.value ? Number(target.value) : undefined,
                                })
                              }
                            >
                              <option value="">No check</option>
                              {inputOptions}
                            </select>
                          )}
                        </Field>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <Button
              disabled={results.length >= MAX_FIELDS}
              onClick={() => addItem('results', newResult)}
            >
              <Icon icon={Add01Icon} size={16} />
              Add result
            </Button>
          </>
        )}
        <div className="mt-6">
          <LocatorFields
            label={draft.list ? '“No rows” message' : '“Nothing found” message'}
            hint={
              draft.list
                ? 'Optional. The element the site shows when the list is empty, so a run can report an empty list instead of failing.'
                : 'Optional. The element the site shows when no record matches, so a run can report that instead of failing.'
            }
            value={draft.notFound}
            onChange={(notFound) => change({ notFound })}
          />
        </div>
      </Section>

      <div className="mt-8 border-line border-t pt-6">
        {errors.form && (
          <div className="mb-6">
            <Message title="The skill wasn’t saved">{errors.form}</Message>
          </div>
        )}
        {!errors.form && Object.keys(errors).length > 0 && (
          <p role="alert" className="mb-4 text-danger-ink">
            Fix the fields marked above, then save again.
          </p>
        )}
        <div className="flex gap-2">
          <Button type="submit" appearance="primary" disabled={saving}>
            {saving
              ? 'Saving…'
              : editing?.status === 'published'
                ? 'Save new version and test'
                : 'Save and test'}
          </Button>
          <Button appearance="subtle" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </div>
    </form>
  );
}

function ListFields({
  list,
  errors,
  inputOptions,
  hasInputs,
  onChange,
  onChangeColumn,
  onAddColumn,
  onRemoveColumn,
}: {
  list: ListDraft;
  errors: DraftErrors;
  inputOptions: ReactNode;
  hasInputs: boolean;
  onChange: (part: Partial<ListDraft>) => void;
  onChangeColumn: (key: number, part: Partial<ColumnDraft>) => void;
  onAddColumn: () => void;
  onRemoveColumn: (key: number) => void;
}) {
  return (
    <div className="space-y-5">
      <div className="sm:max-w-80">
        <Field
          label="Name of the list"
          required
          hint="What one row is a list of, such as “Orders”."
          error={errors['list-title']}
        >
          {(control) => (
            <input
              {...control}
              value={list.title}
              maxLength={60}
              onChange={(event) => onChange({ title: event.target.value })}
            />
          )}
        </Field>
      </div>
      <LocatorFields
        label="Where the table or list is"
        required
        hint={`A table, or a bulleted or numbered list. Each row of a table, or each item of a list, becomes one row. A run keeps the first ${MAX_ROWS} rows.`}
        value={list.locator}
        error={errors['list-locator']}
        onChange={(locator) => onChange({ locator })}
      />
      <div>
        <h3 className="font-medium">Columns</h3>
        <p className="mt-1 mb-3 text-subtle">
          Each column to read from every row, found by its heading on the page. A list has one
          column; leave its heading empty.
        </p>
        {list.columns.length > 0 && (
          <ul className={listStyles}>
            {list.columns.map(({ key, title, type, required, heading, mustMatch }, index) => (
              <li key={key} data-key={key} className="flex flex-wrap items-start gap-4 p-4">
                <div className="min-w-48 flex-1">
                  <Field label="Label" required error={errors[`column-${key}`]}>
                    {(control) => (
                      <input
                        {...control}
                        value={title}
                        maxLength={60}
                        onChange={(event) => onChangeColumn(key, { title: event.target.value })}
                      />
                    )}
                  </Field>
                </div>
                <div className="w-36">
                  <Field label="Type">
                    {(control) => (
                      <select
                        {...control}
                        value={type}
                        onChange={(event) =>
                          onChangeColumn(key, { type: event.target.value as FieldType })
                        }
                      >
                        <Options labels={typeLabels} />
                      </select>
                    )}
                  </Field>
                </div>
                <RequiredCheckbox
                  checked={required}
                  onChange={(value) => onChangeColumn(key, { required: value })}
                />
                <IconButton
                  className="mt-5"
                  label={`Remove column ${title || index + 1}`}
                  onClick={() => onRemoveColumn(key)}
                >
                  <Icon icon={Delete02Icon} size={16} />
                </IconButton>
                <div className="min-w-48 flex-1 basis-60">
                  <Field
                    label="Heading on the page"
                    hint="Leave empty if it is the same as the label."
                  >
                    {(control) => (
                      <input
                        {...control}
                        value={heading}
                        maxLength={200}
                        placeholder={title}
                        onChange={(event) => onChangeColumn(key, { heading: event.target.value })}
                      />
                    )}
                  </Field>
                </div>
                {hasInputs && (
                  <div className="w-60">
                    <Field
                      label="Every row must equal"
                      hint="Proves the page shows the list you asked for."
                    >
                      {(control) => (
                        <select
                          {...control}
                          value={mustMatch ?? ''}
                          onChange={({ target }) =>
                            onChangeColumn(key, {
                              mustMatch: target.value ? Number(target.value) : undefined,
                            })
                          }
                        >
                          <option value="">No check</option>
                          {inputOptions}
                        </select>
                      )}
                    </Field>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        <Button disabled={list.columns.length >= MAX_FIELDS} onClick={onAddColumn}>
          <Icon icon={Add01Icon} size={16} />
          Add column
        </Button>
      </div>
    </div>
  );
}

function RequiredCheckbox({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="mt-5 flex h-8 items-center gap-2">
      <input
        type="checkbox"
        className="size-4 accent-brand"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      Required
    </label>
  );
}

/** A new sign-in step uses the login stored for the skill's website, when there is one. */
function withLogin(step: StepDraft, logins: LoginSummary[], site: string): StepDraft {
  if (step.action !== 'sign_in') return step;
  const origin = toOrigin(site);
  const match = logins.filter((login) => login.origin === origin);
  return match.length === 1 && match[0] ? { ...step, loginRef: match[0].login_ref } : step;
}

function StepFields({
  step,
  logins,
  loginsLoaded,
  errors,
  inputOptions,
  onChange,
}: {
  step: StepDraft;
  logins: LoginSummary[];
  /** False until the stored logins arrive, so a known login is not shown as deleted meanwhile. */
  loginsLoaded: boolean;
  errors: DraftErrors;
  inputOptions: ReactNode;
  onChange: (part: Partial<StepDraft>) => void;
}) {
  const { key, action, path, locator, inputKey, fixed, text, effect, request, loginRef } = step;
  if (action === 'sign_in') {
    const known = logins.some((login) => login.login_ref === loginRef);
    return (
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Sign-in page"
          required
          hint="Such as /sign-in. Taughtly fills in the form there with the stored login."
          error={errors[`step-${key}-path`]}
        >
          {(control) => (
            <input
              {...control}
              value={path}
              maxLength={2000}
              onChange={(event) => onChange({ path: event.target.value })}
            />
          )}
        </Field>
        <Field
          label="Stored login"
          required
          hint={
            !loginsLoaded
              ? 'Loading the stored logins…'
              : logins.length
                ? 'The username and password stay hidden. Only a Jira site admin can change them.'
                : 'No logins are stored yet. A Jira site admin can add one under Site logins.'
          }
          error={errors[`step-${key}-login`]}
        >
          {(control) => (
            <select
              {...control}
              value={loginRef}
              onChange={(event) => onChange({ loginRef: event.target.value })}
            >
              <option value="">Choose a login</option>
              {loginRef && !known && (
                <option value={loginRef}>{loginsLoaded ? 'Deleted login' : 'Stored login'}</option>
              )}
              {logins.map((login) => (
                <option key={login.login_ref} value={login.login_ref}>
                  Login for {new URL(login.origin).host}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
    );
  }
  if (action === 'navigate') {
    return (
      <Field
        label="Page"
        required
        hint="The part of the address after the website, such as /orders."
        error={errors[`step-${key}-path`]}
      >
        {(control) => (
          <input
            {...control}
            value={path}
            maxLength={2000}
            onChange={(event) => onChange({ path: event.target.value })}
          />
        )}
      </Field>
    );
  }
  const valueError = errors[`step-${key}-value`];
  return (
    <>
      <LocatorFields
        label={action === 'fill' ? 'Field to fill in' : 'What to click'}
        required
        value={locator}
        error={errors[`step-${key}-locator`]}
        onChange={(value) => onChange({ locator: value })}
      />
      {action === 'click' ? (
        <div className="grid gap-4 sm:grid-cols-[15rem_1fr]">
          <Field label="What the click does">
            {(control) => (
              <select
                {...control}
                value={effect}
                onChange={(event) =>
                  onChange({ effect: event.target.value as StepDraft['effect'] })
                }
              >
                <Options labels={effectLabels} />
              </select>
            )}
          </Field>
          {effect === 'submit' && (
            <Field
              label="Path it sends to with POST"
              required
              hint="Only this request may be sent, once, after a person approves the exact change. No payments, deletes, sign-ins or uploads."
              error={errors[`step-${key}-request`]}
            >
              {(control) => (
                <input
                  {...control}
                  value={request}
                  maxLength={300}
                  placeholder="/updates"
                  onChange={(event) => onChange({ request: event.target.value })}
                />
              )}
            </Field>
          )}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
          <Field label="Value">
            {(control) => (
              <select
                {...control}
                value={inputKey ?? fixed}
                onChange={({ target: { value } }) =>
                  onChange(
                    value === 'text' || value === 'on' || value === 'off'
                      ? { inputKey: undefined, fixed: value }
                      : { inputKey: Number(value) },
                  )
                }
              >
                <option value="text">Fixed text</option>
                <option value="on">Turn on</option>
                <option value="off">Turn off</option>
                {inputOptions}
              </select>
            )}
          </Field>
          {inputKey === undefined && fixed === 'text' && (
            <Field label="Text to type" required error={valueError}>
              {(control) => (
                <input
                  {...control}
                  value={text}
                  maxLength={2000}
                  onChange={(event) => onChange({ text: event.target.value })}
                />
              )}
            </Field>
          )}
        </div>
      )}
    </>
  );
}
