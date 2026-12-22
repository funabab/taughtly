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

/** A passed test of one exact contract. Only these let a version out. */
export const passedTestSchema = z.strictObject({
  status: z.literal('passed'),
  contractHash: sha256,
  runId: z.string().min(1),
  testedAt: z.iso.datetime(),
});

/** An edit of a published skill that is not published yet (ADR 0014). Only its owner sees it. */
export const pendingVersionSchema = z.strictObject({
  contract: skillContractSchema,
  contractHash: sha256,
  test: skillTestSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

/** One move of the current-version pointer: who did it, when, and to which version. */
export const versionEventSchema = z.strictObject({
  action: z.enum(['published', 'rolled_back']),
  versionId: z.string().min(1).max(128),
  contractHash: sha256,
  /** The version that was current before, if any. */
  fromVersionId: z.string().min(1).max(128).optional(),
  accountId: z.string().min(1).max(128),
  at: z.iso.datetime(),
});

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
  /** Set on a published skill while its owner prepares the next version. */
  nextVersion: pendingVersionSchema.optional(),
  /** Moves of the current version, oldest first. Missing on skills saved before versions existed. */
  history: z.array(versionEventSchema).max(50).optional(),
});

/** A published version. Written once and never changed, so a rollback can trust its test. */
export const skillVersionSchema = z.strictObject({
  skillId: z.string().min(1).max(128),
  versionId: z.string().min(1).max(128),
  contract: skillContractSchema,
  contractHash: sha256,
  test: passedTestSchema,
  publishedBy: z.string().min(1).max(128),
  publishedAt: z.iso.datetime(),
});

export type RegisteredSkill = z.infer<typeof registeredSkillSchema>;
export type SkillStatus = z.infer<typeof skillStatusSchema>;
export type SkillTest = z.infer<typeof skillTestSchema>;
export type PassedTest = z.infer<typeof passedTestSchema>;
export type PendingVersion = z.infer<typeof pendingVersionSchema>;
export type VersionEvent = z.infer<typeof versionEventSchema>;
export type SkillVersion = z.infer<typeof skillVersionSchema>;
