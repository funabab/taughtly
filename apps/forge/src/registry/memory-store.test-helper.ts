import type { AgentCall, RegistryStore } from '@taughtly/contracts';
import type { SkillRecord } from '@taughtly/skill-schema';

/** In-memory stand-in for Forge storage, for unit tests only. */
export function createMemoryStore() {
  const records = new Map<string, SkillRecord>();
  const calls: AgentCall[] = [];
  const store: RegistryStore = {
    get: async (id) => records.get(id),
    listOwnedBy: async (id) => [...records.values()].filter((r) => r.ownerAccountId === id),
    listPublished: async () => [...records.values()].filter((r) => r.status === 'published'),
    insert: async (record) => void records.set(record.skillId, record),
    replace: async (record, revision) => {
      if (records.get(record.skillId)?.revision !== revision) return false;
      records.set(record.skillId, record);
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
  name: 'Check supplier order status',
  intent: 'Look up the delivery status of a supplier order.',
  effect: 'read_only',
  input_schema: {
    type: 'object',
    additionalProperties: false,
    required: ['order_id'],
    properties: { order_id: { type: 'string', title: 'Order ID' } },
  },
} as const;

export const invoiceContract = {
  ...orderStatusContract,
  name: 'Find an invoice',
  intent: 'Find a customer invoice by its number.',
  input_schema: {
    type: 'object',
    additionalProperties: false,
    required: ['invoice_number'],
    properties: { invoice_number: { type: 'integer', title: 'Invoice number' } },
  },
} as const;
