import { randomUUID } from 'node:crypto';
import {
  type AddedResult,
  addResultInputSchema,
  type CommentVisibility,
  type RegistryActor,
  type RegistryError,
  type RegistryStore,
  type RunErrorCode,
  type RunResult,
  type RunView,
  runIdInputSchema,
  type SkillRun,
  type SkillRunnerPort,
  type SkillRunReport,
  startSkillRunInputSchema,
  startSkillTestInputSchema,
  type TestVerdict,
  type WorkItemPort,
} from '@taughtly/contracts';
import {
  type ExpectedValues,
  type FieldValues,
  type ObjectSchema,
  type OutputSchema,
  type RegisteredSkill,
  type Row,
  type SkillTest,
  validateExpected,
  validateFields,
} from '@taughtly/skill-schema';
import { readableTime } from '../readable-time.js';
import { outputTitles, rowCount, splitResult } from '../result-table.js';
import { parseInputs, type Registry, RegistryFailure } from './service.js';

const POLL_MS = 2_000;
/** Forge stops an action after 55 seconds, so answer well before that. */
const AGENT_WAIT_MS = 35_000;
const MAX_TEST_SAVES = 3;

/** These say nothing about the skill itself, so they never count as a failed test. */
const INCONCLUSIVE: ReadonlySet<RunErrorCode> = new Set([
  'QUOTA',
  'UNKNOWN_OUTCOME',
  'BROWSER_ALLOWANCE_USED',
  'TIMEOUT',
  'PROVIDER_UNAVAILABLE',
  'INTERNAL',
]);

const nextActions: Partial<Record<RunErrorCode, string>> = {
  QUOTA: 'Wait for another run to finish, then try again.',
  TIMEOUT: 'Try again in a moment.',
  PROVIDER_UNAVAILABLE: 'Try again in a moment.',
};

interface Dependencies {
  store: RegistryStore;
  registry: Registry;
  runner: SkillRunnerPort;
  workItems: WorkItemPort;
  now?: () => Date;
  wait?: (ms: number) => Promise<void>;
}

const runNotFound = () =>
  new RegistryFailure({
    code: 'RUN_NOT_FOUND',
    message: 'No run with that ID is available to you.',
  });

export function checkFields(schema: ObjectSchema, values: Record<string, unknown>, what: string) {
  const checked = validateFields(schema, values);
  if (checked.ok) return checked.values;
  throw invalidFields(checked.problems, what);
}

function checkExpected(schema: OutputSchema, values: Record<string, unknown>) {
  const checked = validateExpected(schema, values);
  if (checked.ok) return checked.values;
  throw invalidFields(checked.problems, 'expected results');
}

function invalidFields(problems: string[], what: string) {
  const onlyMissing = problems.every((problem) => problem.endsWith(': required'));
  return new RegistryFailure({
    code: onlyMissing ? 'INPUT_REQUIRED' : 'INPUT_INVALID',
    message: `Nothing was run because the ${what} are not complete and valid.`,
    nextAction: 'Ask the person for the listed values. Do not guess them.',
    details: { problems },
  });
}

function toRunError({ code, message }: { code: RunErrorCode; message: string }): RegistryError {
  const nextAction = nextActions[code];
  return { code, message, ...(nextAction ? { nextAction } : {}) };
}

const quoted = (value: unknown) => `“${String(value)}”`;

/** What is wrong with a list result, compared with the row count and rows the author knows. */
function judgeList(
  field: string,
  actual: unknown,
  { count, rows }: { count?: number; rows: Row[] },
  onPage: number | undefined,
): TestVerdict['problems'] {
  if (!Array.isArray(actual)) return [{ field, message: 'expected a list, but found none' }];
  const found = actual as Row[];
  const problems: TestVerdict['problems'] = [];
  const total = Math.max(onPage ?? found.length, found.length);
  if (count !== undefined && count !== total) {
    problems.push({ field, message: `expected ${count} rows, but found ${total}` });
  }
  for (const known of rows) {
    const cells = Object.entries(known);
    if (!found.some((row) => cells.every(([column, value]) => row[column] === value))) {
      const shown = cells.map(([, value]) => quoted(value)).join(', ');
      problems.push({ field, message: `expected a row with ${shown}, but no row has them` });
    }
  }
  return problems;
}

/** A test passes only when the site was read successfully and showed what the author expected. */
export function judgeTest(view: RunView, expected: ExpectedValues): TestVerdict | null {
  if (!view.finished) return null;
  if (!view.result) {
    const code = view.error?.code ?? 'INTERNAL';
    return {
      verdict: INCONCLUSIVE.has(code) || view.status === 'canceled' ? 'inconclusive' : 'failed',
      problems: [{ message: view.error?.message ?? 'The run ended without a verified result.' }],
    };
  }
  const { outcome, output } = view.result;
  if (outcome === 'not_found' || !output) {
    return {
      verdict: 'failed',
      problems: [{ message: 'The website said that nothing was found.' }],
    };
  }
  const problems = Object.entries(expected).flatMap(([field, value]) => {
    if (typeof value === 'object') {
      return judgeList(field, output[field], value, view.result?.evidence.rows_on_page?.[field]);
    }
    const found = output[field];
    if (found === value) return [];
    const shown = Array.isArray(found) ? 'a list' : quoted(found ?? 'nothing');
    return [{ field, message: `expected ${quoted(value)}, but found ${shown}` }];
  });
  return { verdict: problems.length ? 'failed' : 'passed', problems };
}

/** Rows an answer shows. The whole result, up to 50 rows, stays in `result`. */
export const ANSWER_ROWS = 20;

/** Website text in a Markdown table cell: one line, and no character that starts formatting. */
const cell = (value: string) =>
  value
    .replace(/[\s\p{Cc}]+/gu, ' ')
    .trim()
    .replace(/[\\`*_[\]<>|#~!]/g, (c) => `\\${c}`) || '–';

/** One line an agent can show as it is. Website text can't start a new line in it. */
export function toAnswer(
  result: RunResult,
  labels: { titles: Record<string, string>; columns?: Record<string, Record<string, string>> },
  proof: RunView['proof'] = null,
) {
  const { outcome, evidence } = result;
  const line = (value: string) => value.replace(/[\s\p{Cc}]+/gu, ' ').trim();
  const { values, tables } = splitResult(result, labels);
  const said =
    outcome === 'not_found' || (values.length === 0 && tables.length === 0)
      ? 'The website reported that nothing matches'
      : [
          ...values.map(([title, value]) => `${line(title)}: ${line(value) || '–'}`),
          ...tables.map((table) => `${line(table.title)}: ${rowCount(table)}`),
        ].join('; ');
  const read = `${said} (read from ${line(evidence.source_url)} at ${readableTime(evidence.observed_at)})`;
  const first = proof ? `${read} Proof: ${line(proof.url)}` : read;
  // A list becomes a short Markdown table under the line, so the line still holds the source.
  const blocks = tables
    .filter(({ rows }) => rows.length > 0)
    .map((table) => {
      const shown = table.rows.slice(0, ANSWER_ROWS);
      const more =
        table.total > shown.length
          ? `\n\nShowing ${shown.length} of ${table.total} rows. ${table.total > table.rows.length ? `The result holds the first ${table.rows.length}.` : 'The result holds them all.'}`
          : '';
      return [
        `| ${table.headings.map(cell).join(' | ')} |`,
        `| ${table.headings.map(() => '---').join(' | ')} |`,
        ...shown.map((row) => `| ${row.map(cell).join(' | ')} |`),
      ]
        .join('\n')
        .concat(more);
    });
  return [first, ...blocks].join('\n\n');
}

function describe(view: RunView, skillName: string): string {
  if (!view.finished) return `“${skillName}” is still running. There is no result yet.`;
  if (!view.result) return `“${skillName}” did not return a verified result.`;
  return view.result.outcome === 'not_found'
    ? `“${skillName}” finished. The website itself reported that nothing matches.`
    : `“${skillName}” finished with a verified result.`;
}

export function createRuns({
  store,
  registry,
  runner,
  workItems,
  now = () => new Date(),
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}: Dependencies) {
  async function start(
    actor: RegistryActor,
    { contract, contractHash }: Pick<RegisteredSkill, 'contract' | 'contractHash'>,
    inputs: FieldValues,
    purpose: SkillRun['purpose'],
    expected?: ExpectedValues,
    idempotencyKey: string = randomUUID(),
  ): Promise<SkillRunReport> {
    const response = await runner.start({
      skill: contract,
      contract_hash: contractHash,
      inputs,
      idempotency_key: idempotencyKey,
      actor_account_id: actor.accountId,
    });
    if (!response.ok) {
      const error = toRunError(response.error);
      throw new RegistryFailure({ ...error, details: { runStarted: false } });
    }
    // A repeated key returns the first run, which may already be on a work item: keep its record.
    const earlier = response.duplicate ? await store.getRun(response.run.run_id) : undefined;
    if (earlier?.actorAccountId === actor.accountId) return report(earlier, response.run);
    const run: SkillRun = {
      runId: response.run.run_id,
      skillId: contract.skill_id,
      versionId: contract.version_id,
      contractHash,
      skillName: contract.title,
      actorAccountId: actor.accountId,
      purpose,
      ...(expected ? { expected } : {}),
      startedAt: now().toISOString(),
      revision: 1,
    };
    await store.insertRun(run);
    return report(run, response.run);
  }

  async function getOwnRun(actor: RegistryActor, runId: string): Promise<SkillRun> {
    const run = await store.getRun(runId);
    // The runtime only knows the site, so this is where one person's run stays theirs.
    if (run?.actorAccountId !== actor.accountId) throw runNotFound();
    return run;
  }

  async function readView(runId: string): Promise<RunView> {
    const response = await runner.status(runId);
    if (!response.ok) throw new RegistryFailure(toRunError(response.error));
    return response.run;
  }

  /**
   * Saves the verdict once, and only on the exact unpublished contract that was tested: a draft, or
   * the next version of a published skill. A published version never changes (ADR 0014).
   */
  async function saveTest(run: SkillRun, view: RunView, status: 'passed' | 'failed') {
    for (let attempt = 0; attempt < MAX_TEST_SAVES; attempt++) {
      const skill = await store.get(run.skillId);
      if (!skill) return;
      const testedAt = view.updated_at;
      const test = { status, contractHash: run.contractHash, runId: run.runId, testedAt };
      // Reading an old test again must not replace a newer one.
      const isNewer = (saved: SkillTest) =>
        saved.status === 'untested' || saved.testedAt < testedAt;
      const { nextVersion } = skill;
      let updated: RegisteredSkill;
      if (skill.status === 'draft' && skill.contractHash === run.contractHash) {
        if (!isNewer(skill.test)) return;
        updated = { ...skill, test };
      } else if (nextVersion?.contractHash === run.contractHash) {
        if (!isNewer(nextVersion.test)) return;
        updated = { ...skill, nextVersion: { ...nextVersion, test } };
      } else return;
      const saved = await store.replace(
        { ...updated, revision: skill.revision + 1, updatedAt: now().toISOString() },
        skill.revision,
      );
      if (saved) return;
    }
    throw new RegistryFailure({
      code: 'RESOURCE_CONFLICT',
      message: 'The skill kept changing, so its test result was not saved.',
      nextAction: 'Open the test again.',
    });
  }

  async function report(run: SkillRun, view: RunView): Promise<SkillRunReport> {
    const test = run.purpose === 'test' ? judgeTest(view, run.expected ?? {}) : null;
    if (test && test.verdict !== 'inconclusive') await saveTest(run, view, test.verdict);
    return {
      runId: run.runId,
      skillId: run.skillId,
      versionId: run.versionId,
      skillName: run.skillName,
      purpose: run.purpose,
      status: view.status,
      finished: view.finished,
      result: view.result,
      error: view.error ? toRunError(view.error) : null,
      test,
      addedTo: run.delivery?.status === 'posted' ? run.delivery.issueKey : null,
      message: describe(view, run.skillName),
      proof: view.proof ?? null,
    };
  }

  async function check(actor: RegistryActor, runId: string): Promise<SkillRunReport> {
    const run = await getOwnRun(actor, runId);
    return report(run, await readView(runId));
  }

  const requirePublished = (skill: RegisteredSkill) => {
    if (skill.status === 'published' && skill.contract.effect === 'read_only') return;
    throw new RegistryFailure({
      code: 'TEST_REQUIRED',
      message: `“${skill.contract.title}” is a draft, so nothing was run.`,
      nextAction: 'Test and publish it on the Taughtly page in Jira first.',
      details: { runStarted: false },
    });
  };

  /** An agent must never mistake a failed run for an answer, so failures leave the success path. */
  function forAgent(current: SkillRunReport): SkillRunReport {
    if (!current.error) return current;
    throw new RegistryFailure({
      ...current.error,
      message: `${current.message} ${current.error.message}`,
      details: { runId: current.runId, status: current.status },
    });
  }

  async function waitForAgent(actor: RegistryActor, first: SkillRunReport) {
    let current = first;
    for (let waited = 0; !current.finished && waited < AGENT_WAIT_MS; waited += POLL_MS) {
      await wait(POLL_MS);
      current = await check(actor, current.runId);
    }
    if (current.finished && current.result) {
      const skill = await store.get(current.skillId);
      const labels = outputTitles(skill?.contract.output_schema);
      current = { ...current, answer: toAnswer(current.result, labels, current.proof) };
    }
    return forAgent(current);
  }

  return {
    /** Tests a draft against a value the author looked up themselves. */
    async test(actor: RegistryActor, input: unknown): Promise<SkillRunReport> {
      const { skillId, expectedRevision, inputs, expected } =
        startSkillTestInputSchema.parse(input);
      const skill = await registry.getOwned(actor, skillId, expectedRevision);
      // A published skill is tested through its next version. The current one already passed.
      const candidate = skill.status === 'draft' ? skill : skill.nextVersion;
      if (!candidate) {
        throw new RegistryFailure({
          code: 'RESOURCE_CONFLICT',
          message: 'This version is already tested and published.',
          nextAction: 'Edit the skill to make a new version, then test that.',
        });
      }
      const { input_schema, output_schema } = candidate.contract;
      const values = checkFields(input_schema, inputs, 'inputs');
      return start(actor, candidate, values, 'test', checkExpected(output_schema, expected));
    },

    /** Starts a published skill from the page, which then reads the run until it finishes. */
    async start(actor: RegistryActor, input: unknown): Promise<SkillRunReport> {
      const { skillId, inputs } = startSkillRunInputSchema.parse(input);
      const skill = await registry.getVisible(actor, skillId);
      requirePublished(skill);
      return start(actor, skill, checkFields(skill.contract.input_schema, inputs, 'inputs'), 'use');
    },

    check: (actor: RegistryActor, input: unknown) =>
      check(actor, runIdInputSchema.parse(input).runId),

    /**
     * Starts a published skill for a scheduled check. The same key gives the same run, so a
     * repeated trigger cannot start a second one (ADR 0013).
     */
    async startScheduled(
      actor: RegistryActor,
      skillId: string,
      inputs: FieldValues,
      idempotencyKey: string,
    ): Promise<SkillRunReport> {
      const skill = await registry.getVisible(actor, skillId);
      requirePublished(skill);
      const values = checkFields(skill.contract.input_schema, inputs, 'inputs');
      return start(actor, skill, values, 'use', undefined, idempotencyKey);
    },

    /** Runs a published skill for an agent and waits as long as one call allows. */
    async runForAgent(actor: RegistryActor, skillId: unknown, inputsJson: unknown) {
      const skill = await registry.getVisible(actor, skillId);
      requirePublished(skill);
      const inputs = checkFields(skill.contract.input_schema, parseInputs(inputsJson), 'inputs');
      return waitForAgent(actor, await start(actor, skill, inputs, 'use'));
    },

    async checkForAgent(actor: RegistryActor, runId: unknown) {
      const parsed = runIdInputSchema.safeParse({ runId });
      if (!parsed.success) throw runNotFound();
      return waitForAgent(actor, await check(actor, parsed.data.runId));
    },

    /** Adds one verified result to one work item, once. */
    async addResult(
      actor: RegistryActor,
      input: unknown,
      { scheduled = false }: { scheduled?: boolean } = {},
    ): Promise<AddedResult> {
      const parsed = addResultInputSchema.safeParse(input);
      const issueKey = parsed.success ? parsed.data.issueKey.trim().toUpperCase() : '';
      if (!parsed.success || !/^[A-Z][A-Z0-9_]*-[0-9]+$/.test(issueKey)) {
        throw new RegistryFailure({
          code: 'INPUT_INVALID',
          message: 'Give a run ID and a work item key such as SUP-12.',
        });
      }
      const { runId } = parsed.data;
      const run = await getOwnRun(actor, runId);
      if (run.delivery?.status === 'posted') {
        if (run.delivery.issueKey === issueKey) {
          return addedResult(issueKey, runId, run.delivery.visibility ?? 'unconfirmed');
        }
        throw new RegistryFailure({
          code: 'RESOURCE_CONFLICT',
          message: `This result was already added to ${run.delivery.issueKey}.`,
        });
      }
      if (run.delivery) throw unknownDelivery(run.delivery.issueKey);
      const { result, proof } = await readView(runId);
      if (run.purpose !== 'use' || !result) {
        throw new RegistryFailure({
          code: 'RESULT_NOT_VERIFIED',
          message: 'Only a verified result can be added to a work item. Nothing was added.',
        });
      }
      const skill = await store.get(run.skillId);
      const { titles, columns } = outputTitles(skill?.contract.output_schema);

      // Claim first, so two calls at the same time can never add two comments.
      const claimed: SkillRun = {
        ...run,
        delivery: { status: 'claimed', issueKey, at: now().toISOString() },
        revision: run.revision + 1,
      };
      if (!(await store.replaceRun(claimed, run.revision))) throw unknownDelivery(issueKey);
      const release = () =>
        store.replaceRun({ ...run, revision: claimed.revision + 1 }, claimed.revision);

      let answer: Awaited<ReturnType<WorkItemPort['addComment']>>;
      try {
        const comment = {
          skillName: run.skillName,
          runId,
          result,
          titles,
          columns,
          proof,
          ...(scheduled ? { scheduled } : {}),
        };
        answer = await workItems.addComment(issueKey, comment);
      } catch (error) {
        // Forge stopped the call to ask for consent, so nothing reached Jira.
        if (error instanceof Error && error.name === 'NEEDS_AUTHENTICATION_ERR') {
          await release();
          throw error;
        }
        console.error(
          JSON.stringify({ event: 'delivery.unconfirmed', runId, error: String(error) }),
        );
        throw unknownDelivery(issueKey);
      }
      if (!answer.added) {
        await release();
        throw new RegistryFailure({
          code: 'ACCESS_DENIED',
          message: `Jira did not accept the comment on ${issueKey}. Nothing was added.`,
          nextAction: 'Check that the work item exists and that you can comment on it.',
        });
      }
      const posted: SkillRun = {
        ...claimed,
        delivery: {
          status: 'posted',
          issueKey,
          at: now().toISOString(),
          visibility: answer.visibility,
        },
        revision: claimed.revision + 1,
      };
      if (!(await store.replaceRun(posted, claimed.revision))) {
        console.error(JSON.stringify({ event: 'delivery.not_recorded', runId }));
      }
      return addedResult(issueKey, runId, answer.visibility);
    },
  };
}

const addedResult = (
  issueKey: string,
  runId: string,
  visibility: CommentVisibility,
): AddedResult => ({
  issueKey,
  runId,
  visibility,
  message:
    visibility === 'internal'
      ? `Added to ${issueKey} as an internal comment. Customers can’t see it.`
      : `Added to ${issueKey} as a normal comment. If this is a service project, customers may be able to see it.`,
});

const unknownDelivery = (issueKey: string) =>
  new RegistryFailure({
    code: 'UNKNOWN_OUTCOME',
    message: `The result may already be on ${issueKey}, but Jira did not confirm it.`,
    nextAction: `Check the comments on ${issueKey}. To add it again, run the skill again.`,
  });

export type Runs = ReturnType<typeof createRuns>;
