import { z } from 'zod';
import { skillContractSchema } from './contract.js';

/** A draft is visible to its owner only. A published skill is visible to everyone on the site. */
export const skillStatusSchema = z.enum(['draft', 'published']);

const sha256 = z.string().regex(/^[0-9a-f]{64}$/);

/** The latest independent test. It only counts for the exact contract it ran against. */
export const skillTestSchema = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('untested') }),
  z.strictObject({
    status: z.enum(['passed', 'failed']),
    contractHash: sha256,
    runId: z.string().min(1),
    testedAt: z.iso.datetime(),
  }),
]);

/** What the registry stores around a contract: who owns it, whether it is public, and its test. */
export const registeredSkillSchema = z.strictObject({
  contract: skillContractSchema,
  /** `contractHash(contract)`, calculated when the version was saved. */
  contractHash: sha256,
  ownerAccountId: z.string().min(1).max(128),
  status: skillStatusSchema,
  test: skillTestSchema,
  /** Increases on every change to the record. Writes must name the revision they saw. */
  revision: z.int().min(1),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export type RegisteredSkill = z.infer<typeof registeredSkillSchema>;
export type SkillStatus = z.infer<typeof skillStatusSchema>;
export type SkillTest = z.infer<typeof skillTestSchema>;
