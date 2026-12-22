import { randomUUID } from 'node:crypto';
import {
  createSkillInputSchema,
  type DiscoverSkillsData,
  editSkillInputSchema,
  type RegistryActor,
  type RegistryError,
  type RegistryResult,
  type RegistrySkillSummary,
  type RegistryStore,
  rollbackSkillInputSchema,
  type SkillDetailsData,
  type SkillFieldSummary,
  type SkillVersionsData,
  skillRevisionInputSchema,
} from '@taughtly/contracts';
import {
  canonicalJson,
  contractHash,
  listColumns,
  type ObjectSchema,
  type OutputSchema,
  type RegisteredSkill,
  type SkillContract,
  type SkillVersion,
  skillContractSchema,
  type VersionEvent,
} from '@taughtly/skill-schema';
import { rankSkills } from './rank.js';
import { isPublicSite } from './sites.js';

export const MAX_SKILLS_PER_OWNER = 100;
/** Deleting a skill removes it and every version in one transaction of at most 25 operations. */
export const MAX_VERSIONS_PER_SKILL = 20;
const MAX_HISTORY = 50;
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
    ...(field.type === 'array'
      ? {
          columns: describeFields({
            ...field.items,
            properties: Object.fromEntries(listColumns(field)),
          }),
        }
      : {}),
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

const unchanged = () =>
  new RegistryFailure({
    code: 'INPUT_INVALID',
    message: 'Nothing changed, so nothing was saved.',
    nextAction: 'Change the skill, then save it.',
  });

/** Checks a contract against the canonical schema once the registry has given it its IDs. */
function toContract(draft: Record<string, unknown>, skillId: string, versionId: string) {
  const parsed = skillContractSchema.safeParse({
    ...draft,
    skill_id: skillId,
    version_id: versionId,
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
  if (!parsed.data.allowed_origins.every(isPublicSite)) {
    throw new RegistryFailure({
      code: 'INPUT_INVALID',
      message: 'Skills can only use public websites, not local or internal addresses.',
      nextAction: 'Use a public https address.',
    });
  }
  return parsed.data;
}

/** The current contract of a skill published before versions were stored, as its first version. */
function legacyVersion(record: RegisteredSkill): SkillVersion {
  if (record.test.status !== 'passed')
    throw new Error('A published skill always has a passed test');
  return {
    skillId: record.contract.skill_id,
    versionId: record.contract.version_id,
    contract: record.contract,
    contractHash: record.contractHash,
    test: { ...record.test, status: 'passed' },
    publishedBy: record.ownerAccountId,
    // Nothing changes a published record except publishing, so this is when it was published.
    publishedAt: record.updatedAt,
  };
}

/** Version IDs are v1, v2 …, so the number is all that is needed to pick the next one. */
const versionNumber = (versionId: string) => Number(/^v(\d+)$/.exec(versionId)?.[1] ?? 0);

/** Every version ID this skill has used, including legacy skills published before versions existed. */
function usedVersionIds({ contract, history = [], nextVersion }: RegisteredSkill): string[] {
  return [
    ...new Set([
      contract.version_id,
      ...history.map(({ versionId }) => versionId),
      ...(nextVersion ? [nextVersion.contract.version_id] : []),
    ]),
  ];
}

/** Published versions, counting a skill published before versions were stored as its v1. */
const publishedCount = ({ status, history = [] }: RegisteredSkill) =>
  status === 'published' ? Math.max(1, new Set(history.map(({ versionId }) => versionId)).size) : 0;

/** Contracts that differ only in their version ID describe the same steps. */
const sameSteps = (a: SkillContract, b: SkillContract) =>
  canonicalJson({ ...a, version_id: '' }) === canonicalJson({ ...b, version_id: '' });

/** Other people never see an owner's unpublished edit. */
function asSeenBy(record: RegisteredSkill, actor: RegistryActor): RegisteredSkill {
  if (record.ownerAccountId === actor.accountId || !record.nextVersion) return record;
  const { nextVersion: _hidden, ...shown } = record;
  return shown;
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
    const byId = new Map(
      [...owned, ...shared].map((record) => [record.contract.skill_id, asSeenBy(record, actor)]),
    );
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
      const contract = toContract(draft, randomUUID(), 'v1');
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

    /**
     * Changes a draft in place, or saves the next version of a published skill beside the current
     * one. Either way the change needs its own passed test before it can be published (ADR 0014).
     */
    async edit(actor: RegistryActor, input: unknown): Promise<RegisteredSkill> {
      const { skillId, expectedRevision, contract: draft } = editSkillInputSchema.parse(input);
      const record = await getOwned(actor, skillId, expectedRevision);
      const at = now().toISOString();
      let next: RegisteredSkill;
      if (record.status === 'draft') {
        const contract = toContract(draft, skillId, record.contract.version_id);
        if (sameSteps(contract, record.contract)) throw unchanged();
        next = {
          ...record,
          contract,
          contractHash: await contractHash(contract),
          test: { status: 'untested' },
        };
      } else {
        const pending = record.nextVersion;
        if (!pending && publishedCount(record) >= MAX_VERSIONS_PER_SKILL) {
          throw new RegistryFailure({
            code: 'QUOTA',
            message: `A skill can have up to ${MAX_VERSIONS_PER_SKILL} published versions.`,
            nextAction: 'Create a new skill instead.',
          });
        }
        // Stored versions count too, in case the capped history no longer lists an old one.
        const stored = pending ? [] : await store.listVersions(skillId);
        const used = [...usedVersionIds(record), ...stored.map(({ versionId }) => versionId)];
        const versionId =
          pending?.contract.version_id ?? `v${Math.max(...used.map(versionNumber)) + 1}`;
        const contract = toContract(draft, skillId, versionId);
        if (sameSteps(contract, record.contract)) throw unchanged();
        if (pending && sameSteps(contract, pending.contract)) throw unchanged();
        next = {
          ...record,
          nextVersion: {
            contract,
            contractHash: await contractHash(contract),
            test: { status: 'untested' },
            createdAt: pending?.createdAt ?? at,
            updatedAt: at,
          },
        };
      }
      next = { ...next, revision: record.revision + 1, updatedAt: at };
      if (!(await store.replace(next, expectedRevision))) throw conflict();
      return next;
    },

    /** Drops the pending next version. The current version is untouched. */
    async discardEdit(actor: RegistryActor, input: unknown): Promise<RegisteredSkill> {
      const { skillId, expectedRevision } = skillRevisionInputSchema.parse(input);
      const record = await getOwned(actor, skillId, expectedRevision);
      const { nextVersion, ...kept } = record;
      if (!nextVersion) return record;
      const next = { ...kept, revision: record.revision + 1, updatedAt: now().toISOString() };
      if (!(await store.replace(next, expectedRevision))) throw conflict();
      return next;
    },

    /** Moves the current version back to one that was published and tested before. */
    async rollback(actor: RegistryActor, input: unknown): Promise<RegisteredSkill> {
      const { skillId, expectedRevision, versionId } = rollbackSkillInputSchema.parse(input);
      const record = await getOwned(actor, skillId, expectedRevision);
      const target =
        record.status === 'published' ? await store.getVersion(skillId, versionId) : undefined;
      if (!target) {
        throw new RegistryFailure({
          code: 'INPUT_INVALID',
          message: 'Only a version that was published before can be made current again.',
        });
      }
      if (target.contractHash === record.contractHash) {
        throw new RegistryFailure({
          code: 'RESOURCE_CONFLICT',
          message: `${versionId} is already the current version.`,
        });
      }
      const at = now().toISOString();
      const event: VersionEvent = {
        action: 'rolled_back',
        versionId,
        contractHash: target.contractHash,
        fromVersionId: record.contract.version_id,
        accountId: actor.accountId,
        at,
      };
      const next: RegisteredSkill = {
        ...record,
        // Its own passed test of this exact hash came with it, so no new test is needed.
        contract: target.contract,
        contractHash: target.contractHash,
        test: target.test,
        history: [...(record.history ?? []), event].slice(-MAX_HISTORY),
        revision: record.revision + 1,
        updatedAt: at,
      };
      if (!(await store.replace(next, expectedRevision))) throw conflict();
      return next;
    },

    /** Every published version of a skill the caller can see, newest first. */
    async versions(actor: RegistryActor, input: unknown): Promise<SkillVersionsData> {
      const record = await getVisible(actor, (input as { skillId?: unknown } | undefined)?.skillId);
      const stored = await store.listVersions(record.contract.skill_id);
      // A skill published before versions were stored shows its current contract as its v1.
      const legacy: SkillVersion[] =
        stored.length === 0 && record.status === 'published' && record.test.status === 'passed'
          ? [legacyVersion(record)]
          : [];
      return {
        skillId: record.contract.skill_id,
        currentVersionId: record.contract.version_id,
        versions: [...stored, ...legacy].sort(
          (a, b) => versionNumber(b.versionId) - versionNumber(a.versionId),
        ),
        history: [...(record.history ?? [])].reverse(),
      };
    },

    /**
     * Publishes a tested draft as v1, or a tested next version in place of the current one. Either
     * needs a passed test of its exact contract (Q19). The version is stored once and never changed.
     */
    async publish(actor: RegistryActor, input: unknown): Promise<RegisteredSkill> {
      const { skillId, expectedRevision } = skillRevisionInputSchema.parse(input);
      const record = await getOwned(actor, skillId, expectedRevision);
      const candidate = record.status === 'draft' ? record : record.nextVersion;
      const test = candidate?.test;
      if (!candidate || test?.status !== 'passed' || test.contractHash !== candidate.contractHash) {
        throw new RegistryFailure({
          code: 'TEST_REQUIRED',
          message: 'This version needs a passed test before it can be published.',
          nextAction: 'Test the current version, then publish it.',
        });
      }
      const at = now().toISOString();
      const { contract, contractHash: hash } = candidate;
      const version: SkillVersion = {
        skillId,
        versionId: contract.version_id,
        contract,
        contractHash: hash,
        test: { ...test, status: 'passed' },
        publishedBy: actor.accountId,
        publishedAt: at,
      };
      const history = record.history ?? [];
      // A skill published before versions were stored gets its first version row now.
      const legacy =
        record.status === 'published' && history.length === 0 ? [legacyVersion(record)] : [];
      const events: VersionEvent[] = [
        ...legacy.map(({ versionId, contractHash, publishedBy, publishedAt }) => ({
          action: 'published' as const,
          versionId,
          contractHash,
          accountId: publishedBy,
          at: publishedAt,
        })),
        {
          action: 'published',
          versionId: version.versionId,
          contractHash: hash,
          ...(record.status === 'published' && { fromVersionId: record.contract.version_id }),
          accountId: actor.accountId,
          at,
        },
      ];
      const { nextVersion: _published, ...rest } = record;
      const next: RegisteredSkill = {
        ...rest,
        contract,
        contractHash: hash,
        test: version.test,
        status: 'published',
        history: [...history, ...events].slice(-MAX_HISTORY),
        revision: record.revision + 1,
        updatedAt: at,
      };
      if (!(await store.replace(next, expectedRevision, [...legacy, version]))) throw conflict();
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
      JSON.stringify({
        event: 'registry.unexpected_error',
        requestId,
        error: String(error),
        // Storage errors carry a code, such as INVALID_ENTITY_VALUE. Never the stored values.
        code: (error as { code?: unknown } | null)?.code,
      }),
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
