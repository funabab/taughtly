import type { RegistryActor, SkillRunReport } from '@taughtly/contracts';
import type { FieldValues, RegisteredSkill } from '@taughtly/skill-schema';
import type { Runs } from './registry/runs.js';
import { type Registry, RegistryFailure } from './registry/service.js';

/**
 * A Taughtly macro on a Confluence page (ADR 0017). Viewing the page only reads the last saved
 * answer. A browser run starts only when a signed-in viewer presses Refresh.
 */

/** One macro on one page, as Confluence identifies it. Never taken from the request payload. */
export interface MacroPlace {
  pageId: string;
  localId: string;
}

/** What the page editor chose. Confluence stores it on the macro, in the page. */
export interface LiveAnswerConfig {
  skillId: string;
  inputs: FieldValues;
}

export interface LiveAnswerResult {
  runId: string;
  skillId: string;
  versionId: string;
  skillName: string;
  /** The skill's result titles and the values read, in the skill's order. */
  fields: { title: string; value: string }[];
  outcome: 'found' | 'not_found';
  sourceUrl: string;
  observedAt: string;
  proof: { url: string; expiresAt: string } | null;
}

/** What is saved for one macro. `config` is the skill and inputs the answer belongs to. */
export interface LiveAnswerRecord {
  config: LiveAnswerConfig;
  last?: LiveAnswerResult;
  pending?: { runId: string; actorAccountId: string; startedAt: string };
  /** When the last refresh was asked for, to keep repeated clicks from using browser minutes. */
  refreshedAt?: string;
}

export interface LiveAnswerStore {
  get(place: MacroPlace): Promise<LiveAnswerRecord | undefined>;
  put(place: MacroPlace, record: LiveAnswerRecord): Promise<void>;
}

export interface LiveAnswerView {
  /** The saved answer for the configured skill and inputs, if any. */
  last: LiveAnswerResult | null;
  /** A refresh someone started that has not been saved yet. */
  refreshing: { runId: string; mine: boolean } | null;
  skill: { name: string; versionId: string; inputs: { title: string; value: string }[] } | null;
  /** Why Refresh is not offered, in plain words. Null when it is. */
  blocked: string | null;
}

/** Another refresh within this time reuses the running one or the saved answer. */
export const REFRESH_COOLDOWN_MS = 60_000;
/** A pending run older than this is treated as abandoned, so the macro is never stuck. */
export const PENDING_TIMEOUT_MS = 3 * 60_000;

export function isReadOnly({ contract }: RegisteredSkill) {
  return (contract as { effect?: string }).effect === 'read_only';
}

const sameConfig = (a: LiveAnswerConfig, b: LiveAnswerConfig) =>
  a.skillId === b.skillId && fingerprint(a.inputs) === fingerprint(b.inputs);

function fingerprint(values: FieldValues) {
  return JSON.stringify(Object.entries(values).sort(([a], [b]) => a.localeCompare(b)));
}

/** Reads the macro configuration Confluence passed in the invocation context. */
export function configFrom(raw: unknown): LiveAnswerConfig | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const { skillId, inputs } = raw as { skillId?: unknown; inputs?: unknown };
  if (typeof skillId !== 'string' || !skillId) return undefined;
  if (inputs !== undefined && (typeof inputs !== 'object' || inputs === null)) return undefined;
  return { skillId, inputs: (inputs ?? {}) as FieldValues };
}

const notConfigured = () =>
  new RegistryFailure({
    code: 'INPUT_REQUIRED',
    message: 'Choose a skill and its inputs for this macro first.',
    nextAction: 'Edit the page, select the macro and choose Edit.',
  });

function titlesOf(schema: { properties: Record<string, { title?: string | undefined }> }) {
  return Object.entries(schema.properties).map(([name, { title }]) => ({
    name,
    title: title ?? name,
  }));
}

function shownInputs(skill: RegisteredSkill, inputs: FieldValues) {
  return titlesOf(skill.contract.input_schema)
    .filter(({ name }) => inputs[name] !== undefined)
    .map(({ name, title }) => ({ title, value: String(inputs[name]) }));
}

function toResult(report: SkillRunReport, skill: RegisteredSkill | undefined): LiveAnswerResult {
  const { result } = report;
  if (!result) throw new Error('Only a finished run with a result is saved.');
  const output = result.output ?? {};
  const known = skill ? titlesOf(skill.contract.output_schema) : [];
  const names = [...known.map(({ name }) => name), ...Object.keys(output)].filter(
    (name, index, all) => all.indexOf(name) === index && output[name] !== undefined,
  );
  return {
    runId: report.runId,
    skillId: report.skillId,
    versionId: report.versionId,
    skillName: report.skillName,
    fields: names.map((name) => ({
      title: known.find((field) => field.name === name)?.title ?? name,
      value: shown(output[name]),
    })),
    outcome: result.outcome === 'not_found' || names.length === 0 ? 'not_found' : 'found',
    sourceUrl: result.evidence.source_url,
    observedAt: result.evidence.observed_at,
    proof: report.proof ? { url: report.proof.url, expiresAt: report.proof.expires_at } : null,
  };
}

/** A list result (rows) is summarised. Showing the table itself is left to the list feature. */
function shown(value: unknown): string {
  if (Array.isArray(value)) return value.length === 1 ? '1 row' : `${value.length} rows`;
  return String(value);
}

export function createLiveAnswers({
  registry,
  runs,
  answers,
  now = () => new Date(),
}: {
  registry: Registry;
  runs: Pick<Runs, 'start' | 'check'>;
  answers: LiveAnswerStore;
  now?: () => Date;
}) {
  const age = (time: string) => now().getTime() - new Date(time).getTime();

  /** The skill, if this viewer may run it from a page. Otherwise a plain reason. */
  async function runnable(
    actor: RegistryActor,
    skillId: string,
  ): Promise<{ skill?: RegisteredSkill; blocked: string | null }> {
    const skill = await registry.getVisible(actor, skillId).catch(() => undefined);
    // Skills live in this site's own storage, so another site's skill is never found.
    if (!skill) return { blocked: 'This skill is not available on this site any more.' };
    if (skill.status !== 'published') {
      return {
        skill,
        blocked: `“${skill.contract.title}” is not published, so it can’t run here.`,
      };
    }
    if (!isReadOnly(skill)) {
      return {
        skill,
        blocked: `“${skill.contract.title}” can change data on its website. Pages only show skills that read.`,
      };
    }
    return { skill, blocked: null };
  }

  async function saved(place: MacroPlace, config: LiveAnswerConfig) {
    const record = await answers.get(place);
    // An answer for other inputs must never show as the answer for these.
    return record && sameConfig(record.config, config) ? record : undefined;
  }

  return {
    /** Published read-only skills on this site, for the macro's configuration. */
    async options(actor: RegistryActor) {
      const skills = await registry.list(actor);
      return skills
        .filter((skill) => skill.status === 'published' && isReadOnly(skill))
        .map(({ contract }) => ({
          skillId: contract.skill_id,
          name: contract.title,
          description: contract.intent,
          versionId: contract.version_id,
          inputSchema: contract.input_schema,
        }));
    },

    /** What a page view shows. It never starts a run. */
    async read(actor: RegistryActor, place: MacroPlace, raw: unknown): Promise<LiveAnswerView> {
      const config = configFrom(raw);
      if (!config) throw notConfigured();
      const [{ skill, blocked }, record] = await Promise.all([
        runnable(actor, config.skillId),
        saved(place, config),
      ]);
      const pending =
        record?.pending && age(record.pending.startedAt) < PENDING_TIMEOUT_MS
          ? record.pending
          : undefined;
      return {
        last: record?.last ?? null,
        refreshing: pending
          ? { runId: pending.runId, mine: pending.actorAccountId === actor.accountId }
          : null,
        skill: skill
          ? {
              name: skill.contract.title,
              versionId: skill.contract.version_id,
              inputs: shownInputs(skill, config.inputs),
            }
          : null,
        blocked,
      };
    },

    /**
     * Starts one run for the configured skill and inputs, unless one is already running or the
     * answer was refreshed a moment ago.
     */
    async refresh(actor: RegistryActor, place: MacroPlace, raw: unknown) {
      const config = configFrom(raw);
      if (!config) throw notConfigured();
      const { skill, blocked } = await runnable(actor, config.skillId);
      if (!skill || blocked) {
        throw new RegistryFailure({
          code: 'ACCESS_DENIED',
          message: `${blocked ?? 'This skill is not available.'} Nothing was run.`,
          details: { runStarted: false },
        });
      }
      const record = await saved(place, config);
      const pending = record?.pending;
      if (pending && age(pending.startedAt) < PENDING_TIMEOUT_MS) {
        if (pending.actorAccountId === actor.accountId) return { runId: pending.runId };
        throw new RegistryFailure({
          code: 'QUOTA',
          message: 'Someone else is refreshing this answer right now.',
          nextAction: 'Reload the page in a minute to see it.',
          details: { runStarted: false },
        });
      }
      if (record?.refreshedAt && age(record.refreshedAt) < REFRESH_COOLDOWN_MS) {
        throw new RegistryFailure({
          code: 'QUOTA',
          message: 'This answer was refreshed less than a minute ago, so nothing was run.',
          nextAction: 'Wait a minute before refreshing again.',
          details: { runStarted: false },
        });
      }
      const report = await runs.start(actor, {
        skillId: skill.contract.skill_id,
        inputs: config.inputs,
      });
      // Only skills that read get this far, so a run always starts. Anything else stops here.
      if (!('runId' in report)) {
        throw new RegistryFailure({
          code: 'ACCESS_DENIED',
          message: 'This skill needs an approval first, so a page can’t run it.',
          details: { runStarted: false },
        });
      }
      const startedAt = now().toISOString();
      await answers.put(place, {
        config,
        ...(record?.last ? { last: record.last } : {}),
        pending: { runId: report.runId, actorAccountId: actor.accountId, startedAt },
        refreshedAt: startedAt,
      });
      return { runId: report.runId };
    },

    /** Reads the viewer's own refresh. A verified result becomes the page's saved answer. */
    async check(actor: RegistryActor, place: MacroPlace, raw: unknown, input: unknown) {
      const config = configFrom(raw);
      if (!config) throw notConfigured();
      const report = await runs.check(actor, input);
      if (!report.finished) return { finished: false as const, last: null, error: null };
      const record = await saved(place, config);
      const isPending = record?.pending?.runId === report.runId;
      if (report.result && report.skillId === config.skillId) {
        const skill = await registry.getVisible(actor, report.skillId).catch(() => undefined);
        const last = toResult(report, skill);
        if (isPending || !record?.last || record.last.observedAt < last.observedAt) {
          await answers.put(place, {
            config,
            last,
            ...(record?.refreshedAt ? { refreshedAt: record.refreshedAt } : {}),
          });
        }
        return { finished: true as const, last, error: null };
      }
      if (record && isPending) {
        const { pending: _, ...rest } = record;
        await answers.put(place, rest);
      }
      return {
        finished: true as const,
        last: record?.last ?? null,
        error: report.error ?? {
          code: 'INTERNAL' as const,
          message: 'The run ended without a verified result.',
        },
      };
    },
  };
}

export type LiveAnswers = ReturnType<typeof createLiveAnswers>;
