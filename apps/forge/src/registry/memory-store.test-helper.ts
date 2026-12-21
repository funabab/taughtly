import type { AgentCall, NewSkillContract, RegistryStore } from '@taughtly/contracts';
import type { RegisteredSkill } from '@taughtly/skill-schema';

/** In-memory stand-in for Forge storage, for unit tests only. */
export function createMemoryStore() {
  const records = new Map<string, RegisteredSkill>();
  const calls: AgentCall[] = [];
  const store: RegistryStore = {
    get: async (id) => records.get(id),
    listOwnedBy: async (id) => [...records.values()].filter((r) => r.ownerAccountId === id),
    listPublished: async () => [...records.values()].filter((r) => r.status === 'published'),
    insert: async (record) => void records.set(record.contract.skill_id, record),
    replace: async (record, revision) => {
      if (records.get(record.contract.skill_id)?.revision !== revision) return false;
      records.set(record.contract.skill_id, record);
      return true;
    },
    remove: async (id, revision) => records.get(id)?.revision === revision && records.delete(id),
    recordAgentCall: async (call) => void calls.push(call),
    listAgentCalls: async (id) => calls.filter((call) => call.actorAccountId === id),
  };
  return { store, records, calls };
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
