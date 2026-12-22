import { randomUUID } from 'node:crypto';
import {
  createSkillInputSchema,
  type DiscoverSkillsData,
  type RegistryActor,
  type RegistryError,
  type RegistryResult,
  type RegistrySkillSummary,
  type RegistryStore,
  type SkillDetailsData,
  type SkillFieldSummary,
  skillRevisionInputSchema,
} from '@taughtly/contracts';
import {
  contractHash,
  type ObjectSchema,
  type OutputSchema,
  type RegisteredSkill,
  skillContractSchema,
} from '@taughtly/skill-schema';
import { rankSkills } from './rank.js';
import { isPublicSite } from './sites.js';

export const MAX_SKILLS_PER_OWNER = 100;
const MAX_MATCHES = 5;
const MAX_QUERY_LENGTH = 500;
const MAX_INPUTS_JSON_LENGTH = 20_000;

export class RegistryFailure extends Error {
  constructor(readonly detail: RegistryError) {
    super(detail.message);
  }
}

// One message for "does not exist" and "not yours", so a caller cannot probe for private skills.
const notFound = () =>
  new RegistryFailure({
    code: 'SKILL_NOT_FOUND',
    message: 'No skill with that ID is available to you.',
    nextAction: 'Use discover-skills to list the skills this person can see.',
  });

const conflict = () =>
  new RegistryFailure({
    code: 'RESOURCE_CONFLICT',
    message: 'This skill changed since you opened it.',
    nextAction: 'Reload the library and try again.',
  });

const describeFields = ({
  properties,
  required,
}: ObjectSchema | OutputSchema): SkillFieldSummary[] =>
  Object.entries(properties).map(([name, field]) => ({
    name,
    title: field.title ?? name,
    type: field.type === 'array' ? 'list' : field.type,
    required: required.includes(name),
    ...(field.description ? { description: field.description } : {}),
    ...(field.type !== 'array' && field.enum ? { choices: field.enum } : {}),
    ...(field.type === 'array' ? { columns: describeFields(field.items) } : {}),
  }));

function summarize({ contract, status, test }: RegisteredSkill): RegistrySkillSummary {
  return {
    skillId: contract.skill_id,
    versionId: contract.version_id,
    name: contract.title,
    intent: contract.intent,
    effect: contract.effect,
    sites: contract.allowed_origins,
    inputs: describeFields(contract.input_schema),
    results: describeFields(contract.output_schema),
    status,
    testStatus: test.status,
    canRun: status === 'published',
  };
}

function text(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

export function parseInputs(raw: unknown): Record<string, unknown> {
  // Forge actions only take flat values, so an agent sends the skill's inputs as JSON text.
  const source = raw === undefined || raw === null || raw === '' ? '{}' : raw;
  if (typeof source === 'string' && source.length <= MAX_INPUTS_JSON_LENGTH) {
    try {
      const parsed: unknown = JSON.parse(source);
      if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      // Reported below, the same way as any other value that is not a JSON object.
    }
  }
  throw new RegistryFailure({
    code: 'INPUT_INVALID',
    message: 'inputsJson must be a JSON object, for example {"order_id":"A-100"}.',
    nextAction: 'Send the inputs again as a JSON object.',
  });
}

export function createRegistry(store: RegistryStore, now = () => new Date()) {
  async function visibleTo(actor: RegistryActor): Promise<RegisteredSkill[]> {
    const [owned, shared] = await Promise.all([
      store.listOwnedBy(actor.accountId),
      store.listPublished(),
    ]);
    const byId = new Map([...owned, ...shared].map((record) => [record.contract.skill_id, record]));
    return [...byId.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  // Reads the record itself rather than an index, so access never depends on a stale index.
  async function getVisible(actor: RegistryActor, skillId: unknown): Promise<RegisteredSkill> {
    const id = text(skillId, 64);
    const record = id ? await store.get(id) : undefined;
    if (!record) throw notFound();
    if (record.ownerAccountId !== actor.accountId && record.status !== 'published')
      throw notFound();
    return record;
  }

  async function getOwned(actor: RegistryActor, skillId: string, expectedRevision: number) {
    const record = await getVisible(actor, skillId);
    if (record.ownerAccountId !== actor.accountId) {
      throw new RegistryFailure({
        code: 'ACCESS_DENIED',
        message: 'Only the owner can change this skill.',
      });
    }
    if (record.revision !== expectedRevision) throw conflict();
    return record;
  }

  return {
    list: visibleTo,
    getVisible,
    getOwned,

    async create(actor: RegistryActor, input: unknown): Promise<RegisteredSkill> {
      const { contract: draft } = createSkillInputSchema.parse(input);
      const parsed = skillContractSchema.safeParse({
        ...draft,
        skill_id: randomUUID(),
        version_id: 'v1',
      });
      if (!parsed.success) {
        throw new RegistryFailure({
          code: 'INPUT_INVALID',
          message: 'Some skill details are missing or not valid.',
          details: {
            issues: parsed.error.issues.map(({ path, message }) => ({
              path: path.join('.'),
              message,
            })),
          },
        });
      }
      const contract = parsed.data;
      if (!contract.allowed_origins.every(isPublicSite)) {
        throw new RegistryFailure({
          code: 'INPUT_INVALID',
          message: 'Skills can only use public websites, not local or internal addresses.',
          nextAction: 'Use a public https address.',
        });
      }
      const owned = await store.listOwnedBy(actor.accountId);
      if (owned.length >= MAX_SKILLS_PER_OWNER) {
        throw new RegistryFailure({
          code: 'QUOTA',
          message: `You can keep up to ${MAX_SKILLS_PER_OWNER} skills.`,
          nextAction: 'Delete a skill you no longer need.',
        });
      }
      const at = now().toISOString();
      const record: RegisteredSkill = {
        contract,
        contractHash: await contractHash(contract),
        ownerAccountId: actor.accountId,
        status: 'draft',
        test: { status: 'untested' },
        revision: 1,
        createdAt: at,
        updatedAt: at,
      };
      await store.insert(record);
      return record;
    },

    /** Publishing needs a passed test of this exact contract (Q19). */
    async publish(actor: RegistryActor, input: unknown): Promise<RegisteredSkill> {
      const { skillId, expectedRevision } = skillRevisionInputSchema.parse(input);
      const record = await getOwned(actor, skillId, expectedRevision);
      if (record.test.status !== 'passed' || record.test.contractHash !== record.contractHash) {
        throw new RegistryFailure({
          code: 'TEST_REQUIRED',
          message: 'This skill needs a passed test before it can be published.',
          nextAction: 'Test the current version, then publish it.',
        });
      }
      const next: RegisteredSkill = {
        ...record,
        status: 'published',
        revision: record.revision + 1,
        updatedAt: now().toISOString(),
      };
      if (!(await store.replace(next, expectedRevision))) throw conflict();
      return next;
    },

    async remove(actor: RegistryActor, input: unknown): Promise<void> {
      const { skillId, expectedRevision } = skillRevisionInputSchema.parse(input);
      await getOwned(actor, skillId, expectedRevision);
      if (!(await store.remove(skillId, expectedRevision))) throw conflict();
    },

    async discover(actor: RegistryActor, query: unknown): Promise<DiscoverSkillsData> {
      const ranked = rankSkills(await visibleTo(actor), text(query, MAX_QUERY_LENGTH));
      const matches = ranked
        .slice(0, MAX_MATCHES)
        .map(({ record, reason }) => ({ ...summarize(record), matchReason: reason }));
      const ambiguous = ranked.length > 1 && ranked[0]?.score === ranked[1]?.score;
      return {
        matches,
        ambiguous,
        message:
          matches.length === 0
            ? 'No matching skill is available to this person. Do not invent one.'
            : `Showing ${matches.length} of ${ranked.length} matching skills.`,
      };
    },

    async details(actor: RegistryActor, skillId: unknown): Promise<SkillDetailsData> {
      const record = await getVisible(actor, skillId);
      return {
        ...summarize(record),
        contractHash: record.contractHash,
        ownedByCaller: record.ownerAccountId === actor.accountId,
        updatedAt: record.updatedAt,
      };
    },
  };
}

export type Registry = ReturnType<typeof createRegistry>;

/** Turns a use case into the shared result envelope. Unexpected errors keep their cause in logs only. */
export async function toResult<T>(
  requestId: string,
  useCase: () => Promise<T>,
): Promise<RegistryResult<T>> {
  try {
    return { ok: true, requestId, data: await useCase() };
  } catch (error) {
    // Forge answers this one itself by asking the person for consent, so it must get through.
    if (error instanceof Error && error.name === 'NEEDS_AUTHENTICATION_ERR') throw error;
    if (error instanceof RegistryFailure) return { ok: false, requestId, error: error.detail };
    console.error(
      JSON.stringify({ event: 'registry.unexpected_error', requestId, error: String(error) }),
    );
    return {
      ok: false,
      requestId,
      error: {
        code: 'PROVIDER_UNAVAILABLE',
        message: 'Taughtly could not finish this request.',
        nextAction: 'Try again in a moment.',
      },
    };
  }
}
