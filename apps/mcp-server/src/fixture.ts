// DEVELOPMENT FIXTURE — synthetic local data for the V08 spike only.
//
// The records below are invented examples (the first follows the fictitious
// example in docs/skill-spec.md). They are not real skills, not customer
// data, and must never be presented as real results. The real registry is
// the Forge-backed implementation of SkillRegistryPort (V01, issue #8);
// it replaces this fixture behind the same port without redeploying tools.
//
// The seeded access tokens are likewise local-development only: fixed,
// labelled strings whose hashes are stored by InMemoryAccessTokenStore.
// They exist so a developer can run `pnpm dev:mcp` and connect a client on
// localhost. Never reuse them outside local development.

import type { Clock, SkillRecord, SkillRegistryPort } from '@taughtly/contracts';
import type { InMemoryAccessTokenStore } from './auth.js';

export const FIXTURE_TENANT_ID = 'tenant-demo';

export const DEVELOPMENT_FIXTURE_SKILLS: SkillRecord[] = [
  {
    tenantId: FIXTURE_TENANT_ID,
    skillId: 'supplier-order-status',
    versionId: 'v3',
    title: 'Supplier order status',
    description: 'Retrieve the delivery status of a supplier order by order number.',
    effect: 'read_only',
    inputSchema: {
      type: 'object',
      required: ['order_id'],
      additionalProperties: false,
      properties: {
        order_id: { type: 'string', minLength: 1, description: 'Supplier order number to look up' },
      },
    },
    outputSchema: {
      type: 'object',
      required: ['order_id', 'status'],
      properties: {
        order_id: { type: 'string' },
        status: { type: 'string' },
      },
    },
    testStatus: 'passed',
    tags: ['supplier', 'orders', 'status'],
  },
  {
    tenantId: FIXTURE_TENANT_ID,
    skillId: 'expense-report-summary',
    versionId: 'v1',
    title: 'Expense report summary',
    description: 'Summarize totals and status for an expense report.',
    effect: 'read_only',
    inputSchema: {
      type: 'object',
      required: ['report_id'],
      additionalProperties: false,
      properties: {
        report_id: { type: 'string', minLength: 1, description: 'Expense report identifier' },
        include_pending: {
          type: 'boolean',
          description: 'Include pending (not yet approved) line items in totals',
        },
      },
    },
    outputSchema: {
      type: 'object',
      required: ['report_id', 'status'],
      properties: {
        report_id: { type: 'string' },
        status: { type: 'string' },
        summary: { type: 'string' },
      },
    },
    testStatus: 'passed',
    tags: ['expenses', 'reports', 'finance'],
  },
];

/**
 * In-memory SkillRegistryPort used by the fixture and by tests. Records are
 * held in insertion order; when several versions of one skill exist, the
 * last record for that skill is the active (latest) version.
 */
export class InMemorySkillRegistry implements SkillRegistryPort {
  #records: SkillRecord[];

  constructor(records: SkillRecord[]) {
    this.#records = records.map(cloneRecord);
  }

  listSkills(tenantId: string): Promise<SkillRecord[]> {
    return Promise.resolve(
      this.#records.filter((record) => record.tenantId === tenantId).map(cloneRecord),
    );
  }

  getSkill(tenantId: string, skillId: string, versionId?: string): Promise<SkillRecord | null> {
    const matches = this.#records.filter(
      (record) =>
        record.tenantId === tenantId &&
        record.skillId === skillId &&
        (versionId === undefined || record.versionId === versionId),
    );
    const found = matches[matches.length - 1];
    return Promise.resolve(found === undefined ? null : cloneRecord(found));
  }

  setRecords(records: SkillRecord[]): void {
    this.#records = records.map(cloneRecord);
  }

  addRecord(record: SkillRecord): void {
    this.#records.push(cloneRecord(record));
  }

  removeSkill(tenantId: string, skillId: string): void {
    this.#records = this.#records.filter(
      (record) => !(record.tenantId === tenantId && record.skillId === skillId),
    );
  }
}

export function createDevelopmentFixtureRegistry(): InMemorySkillRegistry {
  return new InMemorySkillRegistry(DEVELOPMENT_FIXTURE_SKILLS);
}

/** Local-development bearer tokens. Fixture only — see the file header. */
export const DEVELOPMENT_TOKENS = {
  demoFullAccess: 'taughtly-dev-demo-full-access',
  demoReadOnly: 'taughtly-dev-demo-readonly',
  otherTenant: 'taughtly-dev-other-tenant',
} as const;

export async function seedDevelopmentTokens(
  store: InMemoryAccessTokenStore,
  clock: Clock,
): Promise<void> {
  const expiresAt = clock() + 24 * 60 * 60;
  const allSkillIds = DEVELOPMENT_FIXTURE_SKILLS.map((record) => record.skillId);
  await store.issue({
    token: DEVELOPMENT_TOKENS.demoFullAccess,
    tokenId: 'tok-dev-demo-full',
    tenantId: FIXTURE_TENANT_ID,
    clientId: 'dev-client-full',
    skillIds: allSkillIds,
    actions: ['discover_skills', 'get_skill_details', 'execute_skill'],
    expiresAt,
  });
  await store.issue({
    token: DEVELOPMENT_TOKENS.demoReadOnly,
    tokenId: 'tok-dev-demo-readonly',
    tenantId: FIXTURE_TENANT_ID,
    clientId: 'dev-client-readonly',
    skillIds: allSkillIds,
    actions: ['discover_skills', 'get_skill_details'],
    expiresAt,
  });
  await store.issue({
    token: DEVELOPMENT_TOKENS.otherTenant,
    tokenId: 'tok-dev-other',
    tenantId: 'tenant-other',
    clientId: 'dev-client-other',
    skillIds: [],
    actions: ['discover_skills', 'get_skill_details', 'execute_skill'],
    expiresAt,
  });
}

function cloneRecord(record: SkillRecord): SkillRecord {
  return {
    ...record,
    inputSchema: { ...record.inputSchema },
    outputSchema: { ...record.outputSchema },
    tags: [...record.tags],
  };
}
