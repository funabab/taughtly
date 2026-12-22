import { randomUUID } from 'node:crypto';
import {
  type AddedResult,
  addResultInputSchema,
  approveChangeInputSchema,
  type ChangeRequest,
  type CommentVisibility,
  changeIdInputSchema,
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
  APPROVAL_TTL_MS,
  type ChangePlan,
  type ExpectedValues,
  type FieldValues,
  type ObjectSchema,
  type OutputSchema,
  planChange,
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

/** A write skill's run or test that waits for the person to approve the exact change in Jira. */
export interface ChangeNeeded {
  approvalRequired: true;
  changeId: string;
  skillName: string;
  purpose: ChangeRequest['purpose'];
  plan: ChangePlan;
  expiresAt: string;
  /** The exact change in words, for a person or an agent to show as it is. */
  change: string;
  message: string;
}

/** A change request as the person who asked sees it, with what the page needs to approve it. */
export interface ChangeView extends ChangeRequest {
  expired: boolean;
  /** The version the change was planned on. The page sends it with the approval. */
  skill: { contract: RegisteredSkill['contract']; contractHash: string } | null;
}

/** The exact change in plain words. Website text cannot start a new line in it. */
export function describeChange(plan: ChangePlan): string {
  const line = (value: unknown) =>
    String(value)
      .replace(/[\s\p{Cc}]+/gu, ' ')
      .trim();
  const fields = plan.fields.map(({ field, value }) => `${line(field)}: “${line(value)}”`);
  const path = new URL(plan.request.url).pathname;
  return [
    `Site: ${plan.site}`,
    `Page: ${plan.page}`,
    `Fills in: ${fields.join('; ') || 'nothing'}`,
    `Presses: “${line(plan.button)}”, which sends ${plan.request.method} ${path}`,
    // A separator, not a full stop, so an address never ends in a dot that Rovo makes part of a link.
  ].join(' | ');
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
  // A write skill's test stopped before its submit, after every check passed (ADR 0016).
  if (outcome === 'dry_run') return { verdict: 'passed', problems: [] };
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
  proofBefore: RunView['proof_before'] = null,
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
  const after = proof ? ` Proof after: ${line(proof.url)}` : '';
  const first = proofBefore
    ? `${read} Proof before: ${line(proofBefore.url)}${after}`
    : proof
      ? `${read} Proof: ${line(proof.url)}`
      : read;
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
    approvalId?: string,
    idempotencyKey: string = randomUUID(),
    trigger: 'person' | 'schedule' = 'person',
  ): Promise<SkillRunReport> {
    const response = await runner.start({
      skill: contract,
      contract_hash: contractHash,
      inputs,
      idempotency_key: idempotencyKey,
      actor_account_id: actor.accountId,
      purpose,
      trigger,
      ...(approvalId ? { approval_id: approvalId } : {}),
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
      proofBefore: view.proof_before ?? null,
    };
  }

  /** Records what a write skill would change, for the person who asked to approve in Jira. */
  async function requestChange(
    actor: RegistryActor,
    skill: Pick<RegisteredSkill, 'contract' | 'contractHash'>,
    inputs: FieldValues,
    purpose: ChangeRequest['purpose'],
    requestedVia: ChangeRequest['requestedVia'],
  ): Promise<ChangeNeeded> {
    const plan = planChange(skill.contract, inputs);
    if (!plan) throw new Error('Only a write skill needs an approval.');
    const created = now();
    const change: ChangeRequest = {
      changeId: randomUUID(),
      skillId: skill.contract.skill_id,
      versionId: skill.contract.version_id,
      contractHash: skill.contractHash,
      skillName: skill.contract.title,
      actorAccountId: actor.accountId,
      purpose,
      requestedVia,
      inputs,
      plan,
      createdAt: created.toISOString(),
      expiresAt: new Date(created.getTime() + APPROVAL_TTL_MS).toISOString(),
      status: 'pending',
      revision: 1,
    };
    await store.insertChange(change);
    const words = describeChange(plan);
    return {
      approvalRequired: true,
      changeId: change.changeId,
      skillName: change.skillName,
      purpose,
      plan,
      expiresAt: change.expiresAt,
      change: words,
      message:
        `“${change.skillName}” changes data, so nothing was sent yet. ` +
        'The person must approve this exact change in the Taughtly app in Jira (Apps > Taughtly) within 15 minutes. ' +
        'Rovo and other agents cannot approve it.',
    };
  }

  async function getOwnChange(actor: RegistryActor, changeId: unknown): Promise<ChangeRequest> {
    const parsed = changeIdInputSchema.safeParse({ changeId });
    const change = parsed.success ? await store.getChange(parsed.data.changeId) : undefined;
    if (change?.actorAccountId !== actor.accountId) {
      throw new RegistryFailure({
        code: 'RUN_NOT_FOUND',
        message: 'No change request with that ID is available to you.',
      });
    }
    return change;
  }

  const isExpired = (change: ChangeRequest) => Date.parse(change.expiresAt) <= now().getTime();

  async function check(actor: RegistryActor, runId: string): Promise<SkillRunReport> {
    const run = await getOwnRun(actor, runId);
    return report(run, await readView(runId));
  }

  const requirePublished = (skill: RegisteredSkill) => {
    // A changing skill is published too; it still runs only after a person's approval (ADR 0016).
    if (skill.status === 'published') return;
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
      const said = toAnswer(current.result, labels, current.proof, current.proofBefore ?? null);
      // A sent change says so first, so nobody mistakes it for a lookup.
      current = {
        ...current,
        answer: current.result.change?.submitted ? `Change sent. ${said}` : said,
      };
    }
    return forAgent(current);
  }

  return {
    /** Tests a draft against a value the author looked up themselves. */
    async test(actor: RegistryActor, input: unknown): Promise<SkillRunReport | ChangeNeeded> {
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
      if (candidate.contract.effect === 'write') {
        // A changed record has a new reference each time, so there is nothing fixed to expect.
        try {
          return await start(actor, candidate, values, 'test', {});
        } catch (error) {
          // Only a practice site really submits in a test, and that needs an approval too.
          if (!(error instanceof RegistryFailure) || error.detail.code !== 'APPROVAL_REQUIRED') {
            throw error;
          }
          return requestChange(actor, candidate, values, 'test', 'app');
        }
      }
      return start(actor, candidate, values, 'test', checkExpected(output_schema, expected));
    },

    /** Starts a published skill from the page, which then reads the run until it finishes. */
    async start(actor: RegistryActor, input: unknown): Promise<SkillRunReport | ChangeNeeded> {
      const { skillId, inputs } = startSkillRunInputSchema.parse(input);
      const skill = await registry.getVisible(actor, skillId);
      requirePublished(skill);
      const values = checkFields(skill.contract.input_schema, inputs, 'inputs');
      if (skill.contract.effect === 'write') {
        return requestChange(actor, skill, values, 'use', 'app');
      }
      return start(actor, skill, values, 'use');
    },

    /** The person's change requests from the last 30 days, newest first, with what approving needs. */
    async listChanges(actor: RegistryActor): Promise<ChangeView[]> {
      const changes = await store.listChangesOf(actor.accountId);
      return Promise.all(
        changes.map(async (change) => {
          const skill = await store.get(change.skillId);
          const same = skill?.contractHash === change.contractHash;
          return {
            ...change,
            expired: change.status === 'pending' && isExpired(change),
            skill:
              skill && same ? { contract: skill.contract, contractHash: skill.contractHash } : null,
          };
        }),
      );
    },

    /**
     * Starts the approved change. Only the Taughtly page calls this, right after the person approved
     * it there. The runtime checks the approval itself: same values, page, request and person, once.
     */
    async runApproved(actor: RegistryActor, input: unknown): Promise<SkillRunReport> {
      const parsed = approveChangeInputSchema.safeParse(input);
      if (!parsed.success) {
        throw new RegistryFailure({ code: 'INPUT_INVALID', message: 'Approve a change first.' });
      }
      const change = await getOwnChange(actor, parsed.data.changeId);
      if (change.status !== 'pending') {
        throw new RegistryFailure({
          code: 'APPROVAL_INVALID',
          message: 'This change was already approved and run. Ask for it again to repeat it.',
        });
      }
      if (isExpired(change)) {
        throw new RegistryFailure({
          code: 'APPROVAL_EXPIRED',
          message: 'This change waited more than 15 minutes. Ask for it again.',
        });
      }
      const stored = await store.get(change.skillId);
      // A test may be of the next version of a published skill.
      const skill =
        stored?.contractHash === change.contractHash
          ? stored
          : change.purpose === 'test' && stored?.nextVersion?.contractHash === change.contractHash
            ? stored.nextVersion
            : undefined;
      if (!stored || !skill) {
        throw new RegistryFailure({
          code: 'APPROVAL_INVALID',
          message: 'The skill changed since this change was asked for. Ask for it again.',
        });
      }
      if (change.purpose === 'use') requirePublished(stored);
      // Claim it first, so the same request can never start two runs.
      const claimed: ChangeRequest = {
        ...change,
        status: 'approved',
        approvalId: parsed.data.approvalId,
        approvedAt: now().toISOString(),
        revision: change.revision + 1,
      };
      if (!(await store.replaceChange(claimed, change.revision))) {
        throw new RegistryFailure({
          code: 'RESOURCE_CONFLICT',
          message: 'This change is already being run.',
        });
      }
      // If the runtime refuses, nothing was sent, and this request stays used: ask again.
      const report = await start(
        actor,
        skill,
        change.inputs,
        change.purpose,
        change.purpose === 'test' ? {} : undefined,
        parsed.data.approvalId,
      );
      const started = { ...claimed, runId: report.runId, revision: claimed.revision + 1 };
      if (!(await store.replaceChange(started, claimed.revision))) {
        console.error(JSON.stringify({ event: 'change.run_not_recorded', runId: report.runId }));
      }
      return report;
    },

    /** For agents: whether the person approved, and once the change ran, its verified answer. */
    async checkChangeForAgent(actor: RegistryActor, changeId: unknown) {
      const change = await getOwnChange(actor, changeId);
      if (change.status === 'pending') {
        const expired = isExpired(change);
        return {
          approvalRequired: true as const,
          changeId: change.changeId,
          skillName: change.skillName,
          approved: false,
          expired,
          change: describeChange(change.plan),
          message: expired
            ? 'Nobody approved this change within 15 minutes, so nothing was sent. Ask again to repeat it.'
            : 'Not approved yet, so nothing was sent. The person approves it in the Taughtly app in Jira (Apps > Taughtly).',
        };
      }
      if (!change.runId) {
        return {
          approvalRequired: true as const,
          changeId: change.changeId,
          skillName: change.skillName,
          approved: true,
          expired: false,
          change: describeChange(change.plan),
          message: 'Approved, but the run did not start. Nothing was sent.',
        };
      }
      return waitForAgent(actor, await check(actor, change.runId));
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
      // Nothing unattended may change data. The runtime refuses it too (ADR 0016).
      if (skill.contract.effect === 'write') {
        throw new RegistryFailure({
          code: 'ACCESS_DENIED',
          message: 'A schedule can never run a skill that changes data.',
          details: { runStarted: false },
        });
      }
      const values = checkFields(skill.contract.input_schema, inputs, 'inputs');
      return start(actor, skill, values, 'use', undefined, undefined, idempotencyKey, 'schedule');
    },

    /** Runs a published skill for an agent and waits as long as one call allows. */
    async runForAgent(actor: RegistryActor, skillId: unknown, inputsJson: unknown) {
      const skill = await registry.getVisible(actor, skillId);
      requirePublished(skill);
      const inputs = checkFields(skill.contract.input_schema, parseInputs(inputsJson), 'inputs');
      // An agent can ask for a change, never approve it (ADR 0016).
      if (skill.contract.effect === 'write') {
        return requestChange(actor, skill, inputs, 'use', 'agent');
      }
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
