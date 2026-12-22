import type {
  AgentCall,
  ChangeRequest,
  NewSkillContract,
  RegistryStore,
  RunErrorCode,
  RunResult,
  RunView,
  SkillRun,
  SkillRunnerPort,
  StartRunRequest,
} from '@taughtly/contracts';
import type { RegisteredSkill, SkillVersion } from '@taughtly/skill-schema';

/** In-memory stand-in for Forge storage, for unit tests only. */
export function createMemoryStore() {
  const records = new Map<string, RegisteredSkill>();
  const calls: AgentCall[] = [];
  const runs = new Map<string, SkillRun>();
  const changes = new Map<string, ChangeRequest>();
  const versions = new Map<string, SkillVersion>();
  const versionKey = (skillId: string, versionId: string) => `${skillId}:${versionId}`;
  const store: RegistryStore = {
    get: async (id) => records.get(id),
    listOwnedBy: async (id) => [...records.values()].filter((r) => r.ownerAccountId === id),
    listPublished: async () => [...records.values()].filter((r) => r.status === 'published'),
    insert: async (record) => void records.set(record.contract.skill_id, record),
    replace: async (record, revision, added = []) => {
      if (records.get(record.contract.skill_id)?.revision !== revision) return false;
      // Published versions are written once, like the Forge store's condition on a new key.
      if (added.some((v) => versions.has(versionKey(v.skillId, v.versionId)))) return false;
      records.set(record.contract.skill_id, record);
      for (const v of added) versions.set(versionKey(v.skillId, v.versionId), v);
      return true;
    },
    remove: async (id, revision) => {
      if (records.get(id)?.revision !== revision) return false;
      for (const [key, v] of versions) if (v.skillId === id) versions.delete(key);
      return records.delete(id);
    },
    listVersions: async (id) => [...versions.values()].filter((v) => v.skillId === id),
    getVersion: async (id, versionId) => versions.get(versionKey(id, versionId)),
    recordAgentCall: async (call) => void calls.push(call),
    listAgentCalls: async (id) => calls.filter((call) => call.actorAccountId === id),
    getRun: async (id) => runs.get(id),
    insertRun: async (run) => void runs.set(run.runId, run),
    replaceRun: async (run, revision) => {
      if (runs.get(run.runId)?.revision !== revision) return false;
      runs.set(run.runId, run);
      return true;
    },
    getChange: async (id) => changes.get(id),
    insertChange: async (change) => void changes.set(change.changeId, change),
    replaceChange: async (change, revision) => {
      if (changes.get(change.changeId)?.revision !== revision) return false;
      changes.set(change.changeId, change);
      return true;
    },
    listChangesOf: async (id) =>
      [...changes.values()].filter((change) => change.actorAccountId === id).reverse(),
  };
  return { store, records, calls, runs, changes, versions };
}

export const orderStatusContract = {
  schema_version: '1',
  title: 'Check supplier order status',
  intent: 'Look up the delivery status of a supplier order.',
  effect: 'read_only',
  allowed_origins: ['https://supplier.example'],
  input_schema: {
    type: 'object',
    additionalProperties: false,
    required: ['order_id'],
    properties: { order_id: { type: 'string', title: 'Order ID' } },
  },
  output_schema: {
    type: 'object',
    additionalProperties: false,
    required: ['status'],
    properties: { status: { type: 'string', title: 'Status' } },
  },
  nodes: [
    { id: 's1', op: 'navigate', path: '/orders' },
    { id: 's2', op: 'fill', locator: { label: 'Order' }, value: { ref: 'input.order_id' } },
    { id: 's3', op: 'extract', mapping: { status: { test_id: 'status' } } },
  ],
  assertions: [{ op: 'exists', value: { ref: 'output.status' } }],
} satisfies NewSkillContract;

export const invoiceContract = {
  ...orderStatusContract,
  title: 'Find an invoice',
  intent: 'Find a customer invoice by its number.',
  input_schema: {
    type: 'object',
    additionalProperties: false,
    required: ['invoice_number'],
    properties: { invoice_number: { type: 'integer', title: 'Invoice number' } },
  },
  nodes: [
    { id: 's1', op: 'navigate', path: '/invoices' },
    { id: 's2', op: 'fill', locator: { label: 'No.' }, value: { ref: 'input.invoice_number' } },
    { id: 's3', op: 'extract', mapping: { status: { test_id: 'status' } } },
  ],
} satisfies NewSkillContract;

const at = '2026-12-21T12:00:00.000Z';
export const verified = (output: RunResult['output']): Partial<RunView> => ({
  status: 'succeeded',
  finished: true,
  result: {
    outcome: output ? 'completed' : 'not_found',
    output,
    evidence: { source_url: 'https://supplier.example/orders', observed_at: at, checks: [] },
  },
});
export const failed = (code: RunErrorCode): Partial<RunView> => ({
  status: 'failed',
  finished: true,
  error: { code, message: `Failed with ${code}.` },
});

/** Scripted stand-in for the runtime: each status read takes the next answer, then repeats it. */
export function createFakeRunner(...answers: Partial<RunView>[]) {
  const started: StartRunRequest[] = [];
  const view = (runId: string, part: Partial<RunView> = {}): RunView => ({
    run_id: runId,
    skill_id: 's',
    version_id: 'v1',
    contract_hash: 'a'.repeat(64),
    status: 'queued',
    finished: false,
    result: null,
    error: null,
    proof: null,
    proof_before: null,
    created_at: at,
    updated_at: at,
    ...part,
  });
  const respond = (run: RunView) => ({
    ok: true as const,
    request_id: 'r',
    duplicate: false,
    run,
  });
  const runner: SkillRunnerPort = {
    start: async (request) => {
      started.push(request);
      return respond(view(`run-${started.length}`));
    },
    status: async (runId) =>
      respond(view(runId, answers.length > 1 ? answers.shift() : answers[0])),
  };
  return { runner, started, answers };
}
