import { router } from '@forge/bridge';
import { ArrowLeft02Icon, Loading03Icon } from '@hugeicons/core-free-icons';
import type { AddedResult, SkillRunReport } from '@taughtly/contracts';
import { Icon } from '@taughtly/shared-ui';
import {
  type ExpectedValues,
  type ListField,
  listColumns,
  listFields,
  type ObjectSchema,
  type OutputSchema,
  type RegisteredSkill,
  type Row,
  scalarFields,
} from '@taughtly/skill-schema';
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import type { ChangeNeeded } from '../src/registry/runs.js';
import { messageOf, registry } from './api.js';
import { approveChange } from './approvals.js';
import { Button, Field, Message } from './components.js';
import {
  cellKey,
  countKey,
  type FieldTexts,
  toExpectedList,
  toFieldValues,
} from './field-values.js';
import { ChangesData } from './library.js';

const POLL_MS = 2_000;
const MAX_READ_FAILURES = 3;
const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'medium' });
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const time = new Intl.DateTimeFormat(undefined, { timeStyle: 'short' });

const needsApproval = (answer: SkillRunReport | ChangeNeeded): answer is ChangeNeeded =>
  'approvalRequired' in answer;

/** Reads a run until it finishes, while `isOpen` says the page still shows it. */
async function followRun(first: SkillRunReport, isOpen: () => boolean) {
  let current = first;
  let readFailures = 0;
  while (!current.finished && isOpen()) {
    await wait(POLL_MS);
    if (!isOpen()) break;
    try {
      current = await registry.checkRun(current.runId);
      readFailures = 0;
    } catch (error) {
      // The run continues without this page, so one failed read is not a failed run.
      if (++readFailures >= MAX_READ_FAILURES) throw error;
    }
  }
  return current;
}

/**
 * The exact change a skill will make, and the only place it can be approved (ADR 0016). Approving
 * asks the runtime for a 15-minute, one-use approval of exactly these values, then sends it.
 */
export function ChangeApproval({
  change,
  skill,
  schema,
  onDone,
  onDismiss,
}: {
  change: Pick<ChangeNeeded, 'changeId' | 'skillName' | 'plan' | 'expiresAt' | 'purpose'> & {
    inputs: Record<string, string | number | boolean>;
  };
  /** The version the change was planned on. */
  skill: Pick<RegisteredSkill, 'contract' | 'contractHash'>;
  schema: OutputSchema;
  onDone?: (report: SkillRunReport) => void;
  onDismiss?: () => void;
}) {
  const [state, setState] = useState<'idle' | 'approving' | 'running' | 'done'>('idle');
  const [failure, setFailure] = useState('');
  const [report, setReport] = useState<SkillRunReport>();
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);
  const expired = Date.parse(change.expiresAt) <= Date.now();
  const { plan } = change;

  async function approve() {
    setFailure('');
    setState('approving');
    try {
      const approvalId = await approveChange(skill, change.inputs);
      setState('running');
      const finished = await followRun(
        await registry.runApproved(change.changeId, approvalId),
        () => open.current,
      );
      setReport(finished);
      setState('done');
      onDone?.(finished);
    } catch (error) {
      setFailure(error instanceof Error && !('detail' in error) ? error.message : messageOf(error));
      setState('idle');
    }
  }

  // With `onDone`, the page that asked shows the outcome, so it appears once.
  if (report) return onDone ? null : <Outcome report={report} schema={schema} />;
  return (
    <section
      aria-labelledby={`change-${change.changeId}`}
      className="rounded-xl border border-line-strong bg-surface p-5"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 id={`change-${change.changeId}`} className="text-base leading-5">
          Approve this change to “{change.skillName}”
        </h2>
        <ChangesData />
      </div>
      <p className="mt-1 text-subtle">
        {change.purpose === 'test'
          ? 'This test runs on our practice site, so it really sends the form.'
          : 'Nothing has been sent yet. Check every value: this is exactly what will be sent.'}
      </p>
      <dl className="mt-4 divide-y divide-line rounded-lg border border-line">
        <PlanRow term="Site">{plan.site}</PlanRow>
        <PlanRow term="Page">{plan.page}</PlanRow>
        {plan.fields.map(({ field, value }) => (
          <PlanRow key={field} term={field}>
            “{String(value)}”
          </PlanRow>
        ))}
        <PlanRow term="Button">“{plan.button}”</PlanRow>
        <PlanRow term="Request">
          {plan.request.method} {new URL(plan.request.url).pathname}
        </PlanRow>
      </dl>
      <p className="mt-3 text-subtlest text-xs">
        Your approval covers this one run with these exact values, and it ends at{' '}
        {time.format(new Date(change.expiresAt))}. If anything differs when it runs, nothing is
        sent.
      </p>
      {failure && (
        <div className="mt-4">
          <Message title="Not sent">{failure}</Message>
        </div>
      )}
      {expired ? (
        <div className="mt-4">
          <Message title="This request expired">
            Nobody approved it within 15 minutes, so nothing was sent. Ask for it again.
          </Message>
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button appearance="primary" disabled={state !== 'idle'} onClick={() => void approve()}>
            {state !== 'idle' && (
              <Icon icon={Loading03Icon} size={16} className="motion-safe:animate-spin" />
            )}
            {state === 'approving'
              ? 'Approving…'
              : state === 'running'
                ? 'Sending…'
                : 'Approve and send'}
          </Button>
          {onDismiss && (
            <Button disabled={state !== 'idle'} onClick={onDismiss}>
              Not now
            </Button>
          )}
        </div>
      )}
      {state === 'running' && (
        <p role="status" className="mt-3 text-subtle">
          A cloud browser is filling in the form. This can take up to a minute.
        </p>
      )}
    </section>
  );
}

function PlanRow({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 px-4 py-2.5 sm:grid-cols-[10rem_1fr]">
      <dt className="text-subtle">{term}</dt>
      <dd className="min-w-0 break-words font-medium">{children}</dd>
    </div>
  );
}

export function SchemaFields({
  schema,
  texts,
  errors,
  examples,
  onChange,
}: {
  schema: ObjectSchema;
  texts: FieldTexts;
  errors: Record<string, string>;
  /** Set for inputs. Holds recorded values by field name, if there are any. */
  examples?: Record<string, string>;
  onChange: (name: string, text: string) => void;
}) {
  return Object.entries(schema.properties).map(([name, field]) => {
    const choices = field.type === 'boolean' ? ['true', 'false'] : field.enum;
    const example = examples?.[name];
    const hint = [
      field.description,
      examples && !choices && 'Write it exactly as on the website.',
      example && `Your recording used “${example}”.`,
    ]
      .filter(Boolean)
      .join(' ');
    return (
      <Field
        key={name}
        label={field.title ?? name}
        required={schema.required.includes(name)}
        error={errors[name]}
        {...(hint ? { hint } : {})}
      >
        {(control) =>
          choices ? (
            <select
              {...control}
              value={texts[name] ?? ''}
              onChange={({ target }) => onChange(name, target.value)}
            >
              <option value="">Choose a value</option>
              {choices.map((choice) => (
                <option key={choice} value={choice}>
                  {field.type === 'boolean' ? (choice === 'true' ? 'Yes' : 'No') : choice}
                </option>
              ))}
            </select>
          ) : (
            <input
              {...control}
              value={texts[name] ?? ''}
              autoComplete="off"
              inputMode={field.type === 'string' ? 'text' : 'decimal'}
              maxLength={2000}
              onChange={({ target }) => onChange(name, target.value)}
            />
          )
        }
      </Field>
    );
  });
}

/** Single values and lists the author expects, or the errors to show on the form. */
function toExpected(
  schema: OutputSchema,
  texts: FieldTexts,
): { ok: true; values: ExpectedValues } | { ok: false; errors: Record<string, string> } {
  const scalars = toFieldValues(scalarFields(schema), texts);
  const errors = scalars.ok ? {} : { ...scalars.errors };
  const values: ExpectedValues = scalars.ok ? { ...scalars.values } : {};
  for (const [name, field] of listFields(schema)) {
    const list = toExpectedList(name, field, texts);
    if (list.ok) values[name] = list.value;
    else Object.assign(errors, list.errors);
  }
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, values };
}

const show = (value: string | number | boolean | undefined) =>
  value === undefined || value === ''
    ? 'Empty'
    : value === true
      ? 'Yes'
      : value === false
        ? 'No'
        : value;

function Result({ report, schema }: { report: SkillRunReport; schema: OutputSchema }) {
  if (!report.result) return null;
  const { output, evidence } = report.result;
  const values = Object.entries(output ?? {}).flatMap(([name, value]) =>
    Array.isArray(value) ? [] : [[name, value] as const],
  );
  return (
    <div className="mt-4 rounded-xl border border-line">
      {values.length > 0 && (
        <dl className="divide-y divide-line">
          {values.map(([name, value]) => (
            <div key={name} className="grid gap-1 px-4 py-3 sm:grid-cols-[12rem_1fr]">
              <dt className="text-subtle">{schema.properties[name]?.title ?? name}</dt>
              <dd className="min-w-0 break-words font-medium">{show(value)}</dd>
            </div>
          ))}
        </dl>
      )}
      {listFields(schema).map(([name, field]) => {
        const rows = output?.[name];
        return Array.isArray(rows) ? (
          <ResultTable
            key={name}
            title={field.title ?? name}
            field={field}
            rows={rows}
            total={evidence.rows_on_page?.[name] ?? rows.length}
          />
        ) : null;
      })}
      <p className="break-words border-line border-t px-4 py-3 text-subtlest text-xs first:border-t-0">
        Read from {evidence.source_url} on {dateTime.format(new Date(evidence.observed_at))}
      </p>
    </div>
  );
}

/** A list result as the website showed it, row by row. */
function ResultTable({
  title,
  field,
  rows,
  total,
}: {
  title: string;
  field: ListField;
  rows: Row[];
  total: number;
}) {
  const columns = listColumns(field);
  const count =
    total > rows.length
      ? `The first ${rows.length} of ${total} rows`
      : `${total} ${total === 1 ? 'row' : 'rows'}`;
  return (
    <div className="border-line border-b last:border-b-0">
      <p className="px-4 pt-3 font-medium">
        {title} <span className="font-normal text-subtle">· {count}</span>
      </p>
      {rows.length === 0 ? (
        <p className="px-4 pt-1 pb-3 text-subtle">The website showed no rows.</p>
      ) : (
        <div className="overflow-x-auto px-4 pb-3">
          <table className="mt-2 w-full border-collapse text-left">
            <thead>
              <tr>
                {columns.map(([name, column]) => (
                  <th
                    key={name}
                    scope="col"
                    className="whitespace-nowrap border-line border-b py-2 pr-4 font-normal text-subtle"
                  >
                    {column.title ?? name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                // Rows have no ID of their own, and the list never changes once shown.
                <tr key={index} className="border-line border-b last:border-b-0">
                  {columns.map(([name]) => (
                    <td key={name} className="break-words py-2 pr-4 align-top">
                      {show(row[name])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** What the author knows about a list: how many rows it has, and one row that is in it. */
function ExpectedList({
  name,
  field,
  texts,
  errors,
  onChange,
}: {
  name: string;
  field: ListField;
  texts: FieldTexts;
  errors: Record<string, string>;
  onChange: (key: string, text: string) => void;
}) {
  const title = field.title ?? name;
  return (
    <fieldset className="space-y-5 rounded-xl border border-line p-4">
      <legend className="px-1 font-medium">{title}</legend>
      <div className="sm:max-w-60">
        <Field
          label="Number of rows"
          required
          hint="Count the rows on the website for these inputs."
          error={errors[countKey(name)]}
        >
          {(control) => (
            <input
              {...control}
              value={texts[countKey(name)] ?? ''}
              autoComplete="off"
              inputMode="numeric"
              maxLength={6}
              onChange={({ target }) => onChange(countKey(name), target.value)}
            />
          )}
        </Field>
      </div>
      <div>
        <p className="font-medium">A row you know is there</p>
        <p className="mt-1 text-subtle">
          Fill in the columns you know. The test passes only if one row has all of them.
        </p>
        <div className="mt-4 grid gap-5 sm:grid-cols-2">
          {listColumns(field).map(([column, cell]) => (
            <Field key={column} label={cell.title ?? column} error={errors[cellKey(name, column)]}>
              {(control) => (
                <input
                  {...control}
                  value={texts[cellKey(name, column)] ?? ''}
                  autoComplete="off"
                  inputMode={cell.type === 'string' ? 'text' : 'decimal'}
                  maxLength={2000}
                  onChange={({ target }) => onChange(cellKey(name, column), target.value)}
                />
              )}
            </Field>
          ))}
        </div>
      </div>
    </fieldset>
  );
}

/** Pictures of the page: before and after a sent change, or the page a result was read from. */
function Proof({ report }: { report: SkillRunReport }) {
  if (!report.proofBefore) return <Picture link={report.proof} />;
  return (
    <div className="mt-4 grid gap-4 sm:grid-cols-2">
      <Picture link={report.proofBefore} caption="Before the change was sent." />
      <Picture link={report.proof} caption="After the change was sent." />
    </div>
  );
}

/** The page as the cloud browser saw it. Supporting proof only: the values above were checked. */
function Picture({
  link,
  caption,
}: {
  link: SkillRunReport['proof'] | undefined;
  caption?: string;
}) {
  const [broken, setBroken] = useState(false);
  if (!link || broken) return null;
  const { url, expires_at } = link;
  return (
    <figure className={caption ? '' : 'mt-4'}>
      <button
        type="button"
        className="block w-full overflow-hidden rounded-xl border border-line bg-neutral text-left focus-visible:outline-2 focus-visible:outline-offset-2"
        onClick={() => void router.open(url).catch(() => {})}
        aria-label="Open the picture of the page in a new tab"
      >
        <img
          src={url}
          alt="The website page the result was read from"
          className="block h-auto max-h-96 w-full object-cover object-top"
          onError={() => setBroken(true)}
        />
      </button>
      <figcaption className="mt-2 text-subtlest text-xs">
        {caption ?? 'The page as the cloud browser saw it.'} Select it to open full size. The link
        works until {dateTime.format(new Date(expires_at))}.
      </figcaption>
    </figure>
  );
}

function AddToWorkItem({ report }: { report: SkillRunReport }) {
  const [issueKey, setIssueKey] = useState('');
  const [state, setState] = useState<{ busy?: boolean; error?: string; added?: AddedResult }>({});

  async function add(event: FormEvent) {
    event.preventDefault();
    if (!/^[a-z][a-z0-9_]*-\d+$/i.test(issueKey.trim())) {
      setState({ error: 'Enter a work item key, such as SUP-12.' });
      return;
    }
    setState({ busy: true });
    try {
      setState({ added: await registry.addResult(report.runId, issueKey) });
    } catch (error) {
      setState({ error: messageOf(error) });
    }
  }

  if (state.added) {
    return (
      <div className="mt-6">
        <Message appearance="success" title={`Added to ${state.added.issueKey}`}>
          {state.added.message}
        </Message>
      </div>
    );
  }
  return (
    <form onSubmit={add} noValidate className="mt-6 flex max-w-md items-start gap-2">
      <div className="min-w-0 flex-1">
        <Field
          label="Add this result to a work item"
          hint="Adds a comment in your name. In a service project we ask for an internal one, and tell you if customers may be able to see it."
          error={state.error}
        >
          {(control) => (
            <input
              {...control}
              value={issueKey}
              maxLength={64}
              placeholder="SUP-12"
              autoComplete="off"
              onChange={({ target }) => setIssueKey(target.value)}
            />
          )}
        </Field>
      </div>
      <Button type="submit" className="mt-5" disabled={state.busy ?? false}>
        {state.busy ? 'Adding…' : 'Add'}
      </Button>
    </form>
  );
}

/** Tests a draft or a new version against a known answer, or runs a published skill. */
export function RunPanel({
  skill,
  testNext = false,
  examples,
  onPublish,
  onClose,
  backLabel = 'Skill library',
}: {
  skill: RegisteredSkill;
  /** Tests the published skill's pending next version instead of running the current one. */
  testNext?: boolean;
  backLabel?: string;
  /** Recorded input values by field name, right after a skill was made from a recording. */
  examples: Record<string, string>;
  /** Publishes the tested draft. Rejects with a reason to show. */
  onPublish: () => Promise<void>;
  onClose: () => void;
}) {
  const pending = testNext && skill.status === 'published' ? skill.nextVersion : undefined;
  const isTest = skill.status === 'draft' || Boolean(pending);
  // What is tested and published: the draft itself, or the published skill's next version.
  const candidate = pending ?? skill;
  const { title, intent, input_schema, output_schema, version_id } = candidate.contract;
  const changesData = candidate.contract.effect === 'write';
  // A change gets a new reference each time, so its test has no values to expect.
  const expectsValues = isTest && !changesData;
  const formRef = useRef<HTMLFormElement>(null);
  const isOpen = useRef(true);
  const [inputs, setInputs] = useState<FieldTexts>({});
  const [expected, setExpected] = useState<FieldTexts>({});
  const [errors, setErrors] = useState<{
    inputs?: Record<string, string>;
    expected?: Record<string, string>;
  }>({});
  const [report, setReport] = useState<SkillRunReport>();
  const [awaiting, setAwaiting] = useState<
    ChangeNeeded & { inputs: Record<string, string | number | boolean> }
  >();
  const [failure, setFailure] = useState('');
  const [phase, setPhase] = useState<'idle' | 'running' | 'publishing'>('idle');

  useEffect(() => {
    isOpen.current = true;
    return () => {
      isOpen.current = false;
    };
  }, []);

  async function follow(first: SkillRunReport) {
    const current = await followRun(first, () => isOpen.current);
    if (isOpen.current) setReport(current);
  }

  async function start(event: FormEvent) {
    event.preventDefault();
    const typedInputs = toFieldValues(input_schema, inputs);
    const typedExpected = toExpected(output_schema, expectsValues ? expected : {});
    if (!typedInputs.ok || (expectsValues && !typedExpected.ok)) {
      setErrors({
        inputs: typedInputs.ok ? {} : typedInputs.errors,
        expected: !expectsValues || typedExpected.ok ? {} : typedExpected.errors,
      });
      requestAnimationFrame(() =>
        formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
      );
      return;
    }
    setErrors({});
    setFailure('');
    setReport(undefined);
    setAwaiting(undefined);
    setPhase('running');
    try {
      const answer = isTest
        ? await registry.test(
            skill,
            typedInputs.values,
            typedExpected.ok ? typedExpected.values : {},
          )
        : await registry.run(skill, typedInputs.values);
      if (needsApproval(answer)) setAwaiting({ ...answer, inputs: typedInputs.values });
      else await follow(answer);
    } catch (error) {
      setFailure(messageOf(error));
    } finally {
      setPhase('idle');
    }
  }

  async function publish() {
    setFailure('');
    setPhase('publishing');
    try {
      await onPublish();
    } catch (error) {
      setFailure(messageOf(error));
      setPhase('idle');
    }
  }

  const busy = phase !== 'idle';
  // A draft that passed earlier can still be published without another test.
  const passed = report
    ? report.test?.verdict === 'passed'
    : isTest &&
      candidate.test.status === 'passed' &&
      candidate.test.contractHash === candidate.contractHash;
  return (
    <div className="mx-auto max-w-3xl">
      <Button appearance="subtle" className="-ml-3" onClick={onClose}>
        <Icon icon={ArrowLeft02Icon} size={16} />
        {backLabel}
      </Button>
      <h1 className="mt-3 break-words text-2xl leading-7">
        {isTest ? 'Test' : 'Run'} “{title}”
        {pending && <span className="text-subtle"> {version_id}</span>}
      </h1>
      <p className="mt-2 break-words text-subtle">{intent}</p>
      {changesData && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-subtle">
          <ChangesData />
          <span>
            {isTest
              ? 'The test fills in the form and checks it, then stops before sending, except on our practice site.'
              : 'You see the exact change first, and nothing is sent until you approve it.'}
          </span>
        </div>
      )}

      <form ref={formRef} onSubmit={start} noValidate className="mt-6">
        <fieldset disabled={busy} className="space-y-5">
          {Object.keys(input_schema.properties).length === 0 && (
            <p className="text-subtle">This skill needs no inputs.</p>
          )}
          <SchemaFields
            schema={input_schema}
            texts={inputs}
            errors={errors.inputs ?? {}}
            examples={examples}
            onChange={(name, text) => setInputs((current) => ({ ...current, [name]: text }))}
          />
          {expectsValues && (
            <section className="pt-4">
              <h2 className="text-base leading-5">Expected results</h2>
              <p className="mt-1 mb-4 text-subtle">
                Look these up on the website yourself. The test passes only if the skill finds
                exactly the same values. Use a different example from the one you taught.
              </p>
              <div className="space-y-5">
                <SchemaFields
                  schema={scalarFields(output_schema)}
                  texts={expected}
                  errors={errors.expected ?? {}}
                  onChange={(name, text) =>
                    setExpected((current) => ({ ...current, [name]: text }))
                  }
                />
                {listFields(output_schema).map(([name, field]) => (
                  <ExpectedList
                    key={name}
                    name={name}
                    field={field}
                    texts={expected}
                    errors={errors.expected ?? {}}
                    onChange={(key, text) =>
                      setExpected((current) => ({ ...current, [key]: text }))
                    }
                  />
                ))}
              </div>
            </section>
          )}
        </fieldset>
        <Button
          type="submit"
          appearance={passed ? 'default' : 'primary'}
          className="mt-6"
          disabled={busy}
        >
          {phase === 'running' && (
            <Icon icon={Loading03Icon} size={16} className="motion-safe:animate-spin" />
          )}
          {isTest ? 'Run test' : changesData ? 'Review change' : 'Run skill'}
        </Button>
      </form>

      <div role="status" className="mt-6">
        {phase === 'running' && (
          <p className="text-subtle">
            A cloud browser is opening the website. This can take up to a minute.
          </p>
        )}
        {report?.finished && <Outcome report={report} schema={output_schema} />}
      </div>
      {awaiting && (
        <div className="mt-2">
          <ChangeApproval
            key={awaiting.changeId}
            change={awaiting}
            skill={candidate}
            schema={output_schema}
            onDone={(finished) => {
              setReport(finished);
              setAwaiting(undefined);
            }}
            onDismiss={() => setAwaiting(undefined)}
          />
        </div>
      )}
      {failure && (
        <div className="mt-4">
          <Message title={isTest && passed ? 'The skill wasn’t published' : 'No result'}>
            {failure}
          </Message>
        </div>
      )}
      {passed && (
        <Button
          appearance="primary"
          className="mt-6"
          disabled={busy}
          onClick={() => void publish()}
        >
          {phase === 'publishing'
            ? 'Publishing…'
            : pending
              ? `Publish ${version_id}`
              : 'Publish to this site'}
        </Button>
      )}
      {!isTest && report?.result && <AddToWorkItem key={report.runId} report={report} />}
    </div>
  );
}

const testTitles = {
  passed: 'Test passed',
  failed: 'Test failed',
  inconclusive: 'The test couldn’t finish',
};

export function Outcome({ report, schema }: { report: SkillRunReport; schema: OutputSchema }) {
  const { error, result, test } = report;
  const reason = [error?.message, error?.nextAction].filter(Boolean).join(' ');
  if (test) {
    return (
      <>
        <Message
          appearance={test.verdict === 'passed' ? 'success' : 'danger'}
          title={testTitles[test.verdict]}
        >
          {test.verdict === 'passed'
            ? result?.outcome === 'dry_run'
              ? 'The form, every field and the request it sends were all found and checked. The test stopped before sending. You can publish this skill now.'
              : result?.change?.submitted
                ? 'The form was sent on the practice site and the confirmation was checked. You can publish this skill now.'
                : 'The website showed exactly what you expected. You can publish this skill now.'
            : reason ||
              test.problems
                .map(({ field, message }) =>
                  field ? `${schema.properties[field]?.title ?? field}: ${message}` : message,
                )
                .join('. ')}
        </Message>
        <Result report={report} schema={schema} />
        <Proof report={report} />
      </>
    );
  }
  if (!result) {
    return (
      <>
        <Message title="No verified result">{reason}</Message>
        <Proof report={report} />
      </>
    );
  }
  return (
    <>
      <Message
        appearance="success"
        title={
          result.change?.submitted
            ? 'Change sent'
            : result.outcome === 'not_found'
              ? 'Nothing found'
              : 'Verified result'
        }
      >
        {result.change?.submitted
          ? `The approved request (${result.change.request}) was sent once, and the confirmation was checked.`
          : result.outcome === 'not_found'
            ? 'The website itself reported that nothing matches.'
            : 'Every check in this skill passed.'}
      </Message>
      <Result report={report} schema={schema} />
      <Proof report={report} />
    </>
  );
}
