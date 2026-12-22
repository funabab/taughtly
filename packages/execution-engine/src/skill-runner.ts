import {
  type LoginOpener,
  type RunErrorCode,
  type RunResult,
  type SkillPagePort,
  UnsupportedControlError,
} from '@taughtly/contracts';
import {
  type ChangePlan,
  type FieldValues,
  FORBIDDEN_WRITE,
  type ObjectSchema,
  type OutputSchema,
  type OutputValues,
  planChange,
  rowLimit,
  type SkillAssertion,
  type SkillContract,
  type SkillLocator,
  type SkillNode,
  type SkillValue,
  validateOutput,
} from '@taughtly/skill-schema';

/** A run that stopped without a verified result. The message is safe to show. */
export class SkillRunError extends Error {
  override name = 'SkillRunError';
  readonly code: RunErrorCode;

  constructor(code: RunErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

/**
 * How a write skill's submit step is handled (ADR 0016). `read`: there must be none. `dry_run`: check
 * everything up to the submit, then stop. `submit`: a person approved this exact change for this run.
 */
export type SubmitMode = 'read' | 'dry_run' | 'submit';

export interface RunOptions {
  now?: () => number;
  submit?: SubmitMode;
  /** Called once just before the submit, for the proof picture of the page as it was approved. */
  beforeSubmit?: () => Promise<void>;
  /** Decrypts a stored login inside the run. Without it, a skill that signs in fails clearly. */
  openLogin?: LoginOpener;
}

/**
 * Runs one skill on an open page. It performs only the declared nodes, stays on the allowed origins,
 * and returns a result only when every assertion passed. A write skill sends its one declared request
 * only in `submit` mode, and only when the page, the values and the form's target match the plan.
 */
export async function runSkill(
  skill: SkillContract,
  inputs: FieldValues,
  page: SkillPagePort,
  options: RunOptions | (() => number) = {},
): Promise<RunResult> {
  const {
    now = Date.now,
    submit = 'read',
    beforeSubmit,
    openLogin,
  } = typeof options === 'function' ? { now: options } : options;
  let sent = false;
  try {
    return await steps();
  } catch (error) {
    if (!sent || !(error instanceof SkillRunError)) throw error;
    // The change went out, so a later problem never means nothing happened.
    throw new SkillRunError(
      'UNKNOWN_OUTCOME',
      `The change was sent, but its result could not be confirmed. ${error.message} Check the website before trying again.`,
    );
  }

  async function steps(): Promise<RunResult> {
    const raw: Record<string, string> = {};
    /** List results as page text, one record of cells per row. */
    const lists: Record<string, Record<string, string>[]> = {};
    const rowsOnPage: Record<string, number> = {};
    let evidenceUrl = '';
    /** Input values entered so far, to explain why the page may be missing something. */
    const entered: string[] = [];
    let change: RunResult['change'];

    for (const node of skill.nodes) {
      switch (node.op) {
        case 'navigate': {
          const url = resolveUrl(node.path, skill.allowed_origins);
          const { status, blocked } = await page.goto(url);
          if (blocked) throw offOrigin();
          assertSafe(page, skill);
          if (status >= 400) {
            throw new SkillRunError(
              'PROVIDER_UNAVAILABLE',
              `The site answered with HTTP ${status}.`,
            );
          }
          break;
        }
        case 'sign_in':
          await signIn(page, skill, node, openLogin);
          break;
        case 'fill':
          await requireOne(page, skill, node.locator, 'field', entered);
          await fill(page, node, inputValue(node.value, inputs));
          if ('ref' in node.value) {
            const value = inputValue(node.value, inputs);
            if (typeof value === 'string' || typeof value === 'number') entered.push(String(value));
          }
          break;
        case 'click': {
          await requireOne(page, skill, node.locator, 'element', entered);
          if (node.declared_effect !== 'submit') {
            await page.click(node.locator);
            assertNothingBlocked(page);
            break;
          }
          const plan = planChange(skill, inputs);
          if (!plan) throw new SkillRunError('CONTRACT_INVALID', 'This skill may only read.');
          const checks = await checkBeforeSubmit(skill, inputs, page, node.locator, plan);
          const request = `POST ${new URL(plan.request.url).pathname}`;
          if (submit === 'dry_run') {
            return {
              outcome: 'dry_run',
              output: null,
              evidence: evidence(page.currentUrl(), now(), checks),
              change: { submitted: false, request, status: null },
            };
          }
          if (submit !== 'submit') {
            throw new SkillRunError(
              'APPROVAL_REQUIRED',
              'This skill changes data, and this run has no approval for it. Nothing was sent.',
            );
          }
          await beforeSubmit?.();
          page.allowSubmit({ method: plan.request.method, url: plan.request.url });
          // Until the gate says otherwise, assume the change may have gone out.
          sent = true;
          let answer: { sent: boolean; status: number | null } = { sent: true, status: null };
          try {
            await page.click(node.locator);
          } finally {
            answer = await page.waitForSubmit();
            // A click that never sent the request changed nothing.
            sent = answer.sent;
          }
          assertNothingBlocked(page);
          if (!answer.sent) {
            throw new SkillRunError(
              'EFFECT_BLOCKED',
              'The button did not send the approved request.',
            );
          }
          change = { submitted: true, request, status: answer.status };
          if (answer.status !== null && answer.status >= 400) {
            throw new SkillRunError(
              'UNKNOWN_OUTCOME',
              `The site answered with HTTP ${answer.status}.`,
            );
          }
          break;
        }
        case 'extract': {
          const fields = Object.entries(node.mapping);
          const first = fields[0]?.[1];
          const candidates = [first, node.not_found].filter((l) => l !== undefined);
          const found = await page.waitForAny(candidates);
          assertSafe(page, skill);
          if (found === -1) {
            throw await missing(page, await missingResults(page, skill, node.mapping), entered);
          }
          evidenceUrl = page.currentUrl();
          if (node.not_found && (await page.count(node.not_found)) > 0) {
            for (const [, locator] of fields) {
              if ((await page.count(locator)) > 0) {
                throw new SkillRunError(
                  'ASSERTION_FAILED',
                  'The page showed both a record and a "not found" message.',
                );
              }
            }
            return {
              outcome: 'not_found',
              output: null,
              evidence: evidence(evidenceUrl, now(), [
                { check: 'site reported no matching record', passed: true },
              ]),
              ...(change ? { change } : {}),
            };
          }
          for (const [name, locator] of fields) {
            const count = await page.count(locator);
            if (count === 0) {
              if (!skill.output_schema.required.includes(name)) continue;
              throw await missing(page, await missingResults(page, skill, node.mapping), entered);
            }
            if (count > 1) throw repeated(titleOf(skill.output_schema, name), count);
            raw[name] = (await page.text(locator)).trim();
          }
          break;
        }
        case 'extract_list': {
          const read = await readList(page, skill, node, entered);
          lists[node.field] = read.rows;
          rowsOnPage[node.field] = read.total;
          evidenceUrl = page.currentUrl();
          break;
        }
      }
    }

    assertSafe(page, skill);
    const typed = validateOutput(skill.output_schema, {
      ...coerce(skill.output_schema, raw),
      ...Object.fromEntries(
        Object.entries(lists).map(([name, rows]) => {
          const field = skill.output_schema.properties[name];
          const columns = field?.type === 'array' ? field.items : undefined;
          return [name, rows.map((row) => (columns ? coerce(columns, row) : row))];
        }),
      ),
    });
    if (!typed.ok) {
      const problems = typed.problems.map((problem) =>
        readableProblem(skill.output_schema, problem),
      );
      throw new SkillRunError(
        'OUTPUT_INVALID',
        `The page showed a value of the wrong kind. ${problems.join('; ')}.`,
      );
    }

    const checks = skill.assertions.map((a) => evaluate(a, inputs, typed.values));
    const failed = skill.assertions.filter((_, index) => !checks[index]?.passed);
    if (failed.length) {
      throw new SkillRunError(
        'ASSERTION_FAILED',
        `The page may show the wrong record. ${failed.map((a) => explain(a, skill)).join(' ')}`,
      );
    }
    const result: RunResult = {
      outcome: 'completed',
      output: typed.values,
      evidence: evidence(evidenceUrl, now(), checks),
      ...(change ? { change } : {}),
    };
    if (Object.keys(rowsOnPage).length > 0) result.evidence.rows_on_page = rowsOnPage;
    return result;
  }
}

type ListNode = Extract<SkillNode, { op: 'extract_list' }>;

const clean = (text: string) => text.replace(/\s+/g, ' ').trim();

/**
 * Reads one table or list into rows of text, keyed by column. A row keeps only the cells that have
 * text. At most the list's row limit is kept; `total` says how many the page showed.
 */
async function readList(
  page: SkillPagePort,
  skill: SkillContract,
  node: ListNode,
  entered: string[],
): Promise<{ rows: Record<string, string>[]; total: number }> {
  const field = skill.output_schema.properties[node.field];
  if (field?.type !== 'array') {
    throw new SkillRunError('CONTRACT_INVALID', 'The skill reads a list into a single value.');
  }
  const title = titleOf(skill.output_schema, node.field);
  const found = await page.waitForAny([node.locator, ...(node.empty ? [node.empty] : [])]);
  assertSafe(page, skill);
  if (found === -1) throw await missing(page, title, entered);

  const shown = await page.count(node.locator);
  const saysEmpty = node.empty ? (await page.count(node.empty)) > 0 : false;
  if (shown === 0) return { rows: [], total: 0 };
  if (shown > 1) throw repeated(title, shown);
  const list = await page.readList(node.locator, rowLimit(field));
  assertSafe(page, skill);
  if (!list) {
    throw new SkillRunError(
      'SELECTOR_CHANGED',
      `The page showed ${title}, but not as a table or list. The page may have changed.`,
    );
  }
  if (saysEmpty && list.total > 0) {
    throw new SkillRunError(
      'ASSERTION_FAILED',
      `The page showed rows in ${title} and also said that it is empty.`,
    );
  }
  const headers = list.headers.map((header) => clean(header).toLowerCase());
  const columns = Object.entries(node.columns).map(([name, column]) => {
    if ('position' in column) return [name, column.position - 1] as const;
    const index = headers.indexOf(clean(column.header).toLowerCase());
    if (index === -1) {
      throw new SkillRunError(
        'SELECTOR_CHANGED',
        `${title} on the page has no ${quote(column.header)} column. The page may have changed.`,
      );
    }
    return [name, index] as const;
  });
  const rows = list.rows.map((cells) =>
    Object.fromEntries(
      columns.flatMap(([name, index]) => {
        const text = clean(cells[index] ?? '');
        return text ? [[name, text]] : [];
      }),
    ),
  );
  return { rows, total: Math.max(list.total, rows.length) };
}

/** Turns "orders row 2 status: required" into words a person knows, using the titles. */
function readableProblem(schema: OutputSchema, problem: string): string {
  const [, name = '', rest = ''] = /^([a-z0-9_]+)(.*)$/s.exec(problem) ?? [];
  const field = schema.properties[name];
  const columnTitles = field?.type === 'array' ? field.items : undefined;
  const tail = columnTitles
    ? rest.replace(/ ([a-z0-9_]+):/, (_, column: string) => ` ${titleOf(columnTitles, column)}:`)
    : rest;
  return `${titleOf(schema, name)}${tail}`;
}

/**
 * Signs in with a stored login. Messages name the site, never the login: the username and password
 * stay inside this function and the page.
 */
async function signIn(
  page: SkillPagePort,
  skill: SkillContract,
  node: { login_ref: string; path: string },
  openLogin: LoginOpener | undefined,
): Promise<void> {
  const url = resolveUrl(node.path, skill.allowed_origins);
  const { origin } = new URL(url);
  const login = openLogin ? await openLogin(node.login_ref, origin) : null;
  if (!login) {
    throw new SkillRunError(
      'LOGIN_MISSING',
      `This skill signs in to ${origin} with a stored login that no longer exists. ` +
        'A Jira site admin must store a login for that site in Taughtly, and the skill must be edited to use it.',
    );
  }
  const { status, blocked } = await page.goto(url);
  if (blocked) throw offOrigin();
  assertSafe(page, skill);
  if (status >= 400) {
    throw new SkillRunError('PROVIDER_UNAVAILABLE', `The site answered with HTTP ${status}.`);
  }
  let outcome: Awaited<ReturnType<SkillPagePort['signIn']>>;
  try {
    outcome = await page.signIn(login);
  } catch {
    // The original error is dropped on purpose: it could describe what was typed.
    throw new SkillRunError(
      'AUTH_REQUIRED',
      `The sign-in form on ${origin} could not be filled in.`,
    );
  }
  switch (outcome.kind) {
    case 'needs_person':
      throw new SkillRunError(
        'NEEDS_PERSON',
        `Needs a person: ${origin} asked for ${NEEDS_PERSON[outcome.reason]}, which Taughtly does not do yet.`,
      );
    case 'no_form':
      throw new SkillRunError(
        'AUTH_REQUIRED',
        `The page at ${origin}${new URL(url).pathname} showed no sign-in form with one password field.`,
      );
    case 'refused':
      throw new SkillRunError(
        'SIGN_IN_REFUSED',
        `${origin} did not accept the stored login. A Jira site admin should check it and store it again.`,
      );
  }
  assertSafe(page, skill);
}

const NEEDS_PERSON = {
  two_factor: 'a two-factor code',
  remember_me: '"remember me"',
  single_sign_on: 'sign-in through another provider (single sign-on)',
} as const;

/**
 * Proves, without sending anything, that pressing the button would make exactly the planned change.
 * Any difference stops the run (ADR 0016).
 */
async function checkBeforeSubmit(
  skill: SkillContract,
  inputs: FieldValues,
  page: SkillPagePort,
  button: SkillLocator,
  plan: ChangePlan,
): Promise<RunResult['evidence']['checks']> {
  const mismatch = (what: string) =>
    new SkillRunError('EFFECT_MISMATCH', `${what} Nothing was sent.`);
  assertSafe(page, skill);
  const current = new URL(page.currentUrl());
  if (current.origin + current.pathname !== plan.page) {
    throw mismatch('The form is not on the page that was approved.');
  }
  if (await page.hasPasswordField()) {
    throw new SkillRunError('AUTH_REQUIRED', 'The page asks for a password. Nothing was sent.');
  }
  for (const node of skill.nodes) {
    if (node.op !== 'fill') continue;
    const planned = inputValue(node.value, inputs);
    if (planned === undefined) continue;
    if ((await page.value(node.locator)) !== String(planned)) {
      throw mismatch(`${describeLocator(node.locator, 'field')} does not hold the approved value.`);
    }
  }
  const target = await page.formTarget(button);
  if (!target) throw mismatch('The button is not part of a form.');
  if (target.method.toUpperCase() !== plan.request.method || target.url !== plan.request.url) {
    throw mismatch(
      `The form would send ${target.method.toUpperCase()} ${safePath(target.url)}, not the approved request.`,
    );
  }
  if (target.hasFile || /multipart/i.test(target.enctype)) {
    throw new SkillRunError('UNSUPPORTED_OPERATION', 'The form uploads files. Nothing was sent.');
  }
  if (target.hasPayment) {
    throw new SkillRunError(
      'UNSUPPORTED_OPERATION',
      'The page asks for payment. Nothing was sent.',
    );
  }
  if (FORBIDDEN_WRITE.test(new URL(target.url).pathname)) {
    throw new SkillRunError(
      'UNSUPPORTED_OPERATION',
      'The form looks like a payment, delete, sign-in or upload. Nothing was sent.',
    );
  }
  return [
    { check: 'form is on the approved page', passed: true },
    { check: 'every field holds its approved value', passed: true },
    { check: `form sends ${plan.request.method} ${safePath(plan.request.url)}`, passed: true },
    { check: 'no file, payment or password field', passed: true },
  ];
}

function safePath(url: string): string {
  try {
    return new URL(url).pathname.slice(0, 200);
  } catch {
    return 'an unknown address';
  }
}

function resolveUrl(path: string, origins: string[]): string {
  let url: URL;
  try {
    url = new URL(path, origins[0]);
  } catch {
    throw new SkillRunError('CONTRACT_INVALID', 'The skill contains an invalid address.');
  }
  if (!origins.includes(url.origin)) throw offOrigin();
  return url.href;
}

async function fill(
  page: SkillPagePort,
  node: { locator: SkillLocator },
  value: string | number | boolean | undefined,
): Promise<void> {
  // An optional input that was not given leaves the control as it is.
  if (value === undefined) return;
  try {
    await page.fill(node.locator, value);
  } catch (error) {
    if (!(error instanceof UnsupportedControlError)) throw error;
    throw new SkillRunError(
      'UNSUPPORTED_OPERATION',
      `${describeLocator(node.locator, 'field')} could not be filled in. ${error.message}`,
    );
  }
}

function assertNothingBlocked(page: SkillPagePort): void {
  const blocked = page.blockedRequests()[0];
  if (blocked) {
    throw new SkillRunError(
      'EFFECT_BLOCKED',
      `The page tried to send ${blocked}, which could change data. This skill may only read.`,
    );
  }
}

function assertSafe(page: SkillPagePort, skill: SkillContract): void {
  assertNothingBlocked(page);
  assertOrigin(page, skill);
}

function assertOrigin(page: SkillPagePort, skill: SkillContract): void {
  let origin = '';
  try {
    origin = new URL(page.currentUrl()).origin;
  } catch {
    // Not a web address, so not allowed.
  }
  if (!skill.allowed_origins.includes(origin)) throw offOrigin();
}

const offOrigin = () =>
  new SkillRunError('DOMAIN_BLOCKED', 'The site led to an address this skill may not open.');

async function requireOne(
  page: SkillPagePort,
  skill: SkillContract,
  locator: SkillLocator,
  kind: 'field' | 'element',
  entered: string[],
): Promise<void> {
  const found = await page.waitForAny([locator]);
  assertSafe(page, skill);
  if (found === -1) throw await missing(page, describeLocator(locator, kind), entered);
  const count = await page.count(locator);
  if (count !== 1) throw repeated(describeLocator(locator, kind), count);
}

/** The page lacks something the skill needs. Says so without claiming that the record does not exist. */
async function missing(
  page: SkillPagePort,
  what: string,
  entered: string[],
): Promise<SkillRunError> {
  if (await page.hasPasswordField()) {
    return new SkillRunError('AUTH_REQUIRED', 'The site is asking for a sign-in.');
  }
  const values = entered.map(quote).join(' and ');
  const advice = !values
    ? 'The page may have changed since this skill was made.'
    : `Check that ${values} ${entered.length > 1 ? 'are' : 'is'} written exactly as on the website. ` +
      'If the spelling is right, the page may have changed.';
  return new SkillRunError(
    'SELECTOR_CHANGED',
    `The page showed no ${what}${values ? ` for ${values}` : ''}. ${advice}`,
  );
}

const repeated = (what: string, count: number) =>
  new SkillRunError(
    'SELECTOR_CHANGED',
    `The page showed ${what} ${count} times, so the skill can’t tell which one to use.`,
  );

/** Titles of the results the page does not show, such as: “Order number” or “Delivery status”. */
async function missingResults(
  page: SkillPagePort,
  skill: SkillContract,
  mapping: Record<string, SkillLocator>,
): Promise<string> {
  const absent: string[] = [];
  for (const [name, locator] of Object.entries(mapping)) {
    if ((await page.count(locator)) === 0) absent.push(name);
  }
  const required = absent.filter((name) => skill.output_schema.required.includes(name));
  return (required.length ? required : absent)
    .map((name) => titleOf(skill.output_schema, name))
    .join(', ')
    .replace(/, (?=[^,]*$)/, ' or ');
}

const MAX_QUOTED = 80;
function quote(text: string): string {
  const line = text.replace(/\s+/g, ' ').trim();
  return `“${line.length > MAX_QUOTED ? `${line.slice(0, MAX_QUOTED - 1)}…` : line}”`;
}

const titleOf = (schema: ObjectSchema | OutputSchema, name: string) =>
  quote(schema.properties[name]?.title ?? name.replaceAll('_', ' '));

/** Names an element in the page's own words. Test IDs and selectors mean nothing to a reader. */
function describeLocator(locator: SkillLocator, kind: 'field' | 'element'): string {
  if ('label' in locator) return `${quote(locator.label)} field`;
  if (!('role' in locator)) return `${kind} that this skill needs`;
  const { role, name } = locator;
  return `${quote(name)} ${role === 'button' || role === 'link' ? role : kind}`;
}

function explain(assertion: SkillAssertion, skill: SkillContract): string {
  const name = (value: SkillValue): string => {
    if ('literal' in value) return quote(String(value.literal));
    const [scope, field] = value.ref.split('.') as [string, string];
    return scope === 'input'
      ? `the ${titleOf(skill.input_schema, field)} that was entered`
      : `${titleOf(skill.output_schema, field)} on the page`;
  };
  if (assertion.op === 'equal') {
    return `${name(assertion.left)} is not the same as ${name(assertion.right)}.`;
  }
  if (assertion.op === 'every_row') {
    const list = assertion.list.ref.split('.')[1] ?? '';
    const field = skill.output_schema.properties[list];
    const column = field?.type === 'array' ? titleOf(field.items, assertion.column) : '';
    return `A row in ${name(assertion.list)} does not have ${name(assertion.equals)} as its ${column}.`;
  }
  return assertion.op === 'exists'
    ? `${name(assertion.value)} is empty.`
    : `${name(assertion.value)} is not one of the values this skill expects.`;
}

/** A fill only ever names an input or a fixed value, never a list. */
function inputValue(value: SkillValue, inputs: FieldValues) {
  const resolved = resolveValue(value, inputs, {});
  return Array.isArray(resolved) ? undefined : resolved;
}

function resolveValue(value: SkillValue, inputs: FieldValues, output: OutputValues) {
  if ('literal' in value) return value.literal;
  const [scope, name] = value.ref.split('.') as [string, string];
  const source = scope === 'input' ? inputs : output;
  return Object.hasOwn(source, name) ? source[name] : undefined;
}

function evaluate(assertion: SkillAssertion, inputs: FieldValues, output: OutputValues) {
  if (assertion.op === 'every_row') {
    const rows = resolveValue(assertion.list, inputs, output);
    const wanted = resolveValue(assertion.equals, inputs, output);
    return {
      check: `every ${assertion.list.ref}.${assertion.column} equals ${label(assertion.equals)}`,
      passed:
        Array.isArray(rows) &&
        wanted !== undefined &&
        rows.every((row) => row[assertion.column] === wanted),
    };
  }
  if (assertion.op === 'equal') {
    const left = resolveValue(assertion.left, inputs, output);
    return {
      check: `${label(assertion.left)} equals ${label(assertion.right)}`,
      passed: left !== undefined && left === resolveValue(assertion.right, inputs, output),
    };
  }
  const actual = resolveValue(assertion.value, inputs, output);
  if (assertion.op === 'exists') {
    return {
      check: `${label(assertion.value)} exists`,
      passed: actual !== undefined && actual !== '',
    };
  }
  return {
    check: `${label(assertion.value)} is an expected value`,
    passed: assertion.allowed.includes(String(actual)),
  };
}

const label = (value: SkillValue) => ('ref' in value ? value.ref : JSON.stringify(value.literal));

/** Page text is always a string. Only an exact number or boolean converts. */
function coerce(schema: ObjectSchema | OutputSchema, raw: Record<string, string>) {
  return Object.fromEntries(
    Object.entries(raw).map(([name, text]) => {
      const type = schema.properties[name]?.type;
      if ((type === 'number' || type === 'integer') && /^-?\d+(\.\d+)?$/.test(text)) {
        return [name, Number(text)];
      }
      if (type === 'boolean' && (text === 'true' || text === 'false')) {
        return [name, text === 'true'];
      }
      return [name, text];
    }),
  );
}

function evidence(url: string, at: number, checks: RunResult['evidence']['checks']) {
  const { origin, pathname } = new URL(url);
  return { source_url: origin + pathname, observed_at: new Date(at).toISOString(), checks };
}
