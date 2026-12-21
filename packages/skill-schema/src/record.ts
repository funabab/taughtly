import { z } from 'zod';

/** Input names double as JSON keys that an agent fills in, so they stay simple identifiers. */
const inputNameSchema = z
  .string()
  .regex(/^[a-z][a-z0-9_]{0,39}$/, 'Use lowercase letters, numbers and underscores');

const inputPropertySchema = z.strictObject({
  type: z.enum(['string', 'integer', 'number', 'boolean']),
  format: z.literal('date').optional(),
  title: z.string().trim().min(1).max(60),
  description: z.string().trim().max(200).optional(),
});

/** The JSON Schema subset a skill may use for its inputs (docs/skill-spec.md, section 7.1). */
export const inputSchemaSchema = z
  .strictObject({
    type: z.literal('object'),
    additionalProperties: z.literal(false),
    required: z.array(inputNameSchema).max(20),
    properties: z.record(inputNameSchema, inputPropertySchema),
  })
  .refine((schema) => Object.keys(schema.properties).length <= 20, 'Use at most 20 inputs')
  .refine(
    (schema) => schema.required.every((name) => Object.hasOwn(schema.properties, name)),
    'Every required input must be defined',
  );

export const skillEffectSchema = z.enum(['read_only', 'bounded_write', 'consequential_write']);

/**
 * The part of the canonical contract a skill has before it is compiled. Steps, assertions and
 * verification are added by the compiler; a record without them can never run.
 */
export const skillContractSchema = z.strictObject({
  schema_version: z.literal('1'),
  name: z.string().trim().min(3).max(80),
  intent: z.string().trim().min(10).max(500),
  input_schema: inputSchemaSchema,
  effect: skillEffectSchema,
});

/** A draft is visible to its owner only. A published skill is visible to everyone on the site. */
export const skillStatusSchema = z.enum(['draft', 'published']);

/** The latest independent test. It only counts for the exact contract it ran against. */
export const skillTestSchema = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('untested') }),
  z.strictObject({
    status: z.enum(['passed', 'failed']),
    contractHash: z.string(),
    runId: z.string().min(1),
    testedAt: z.iso.datetime(),
  }),
]);

export const skillRecordSchema = z.strictObject({
  skillId: z.string().min(1).max(64),
  versionId: z.string().min(1).max(64),
  contractHash: z.string().regex(/^[0-9a-f]{64}$/),
  contract: skillContractSchema,
  ownerAccountId: z.string().min(1),
  status: skillStatusSchema,
  test: skillTestSchema,
  /** Increases on every change to the record; writes must name the revision they saw. */
  revision: z.int().min(1),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export type InputProperty = z.infer<typeof inputPropertySchema>;
export type InputSchema = z.infer<typeof inputSchemaSchema>;
export type SkillContract = z.infer<typeof skillContractSchema>;
export type SkillEffect = z.infer<typeof skillEffectSchema>;
export type SkillRecord = z.infer<typeof skillRecordSchema>;
export type SkillStatus = z.infer<typeof skillStatusSchema>;
export type SkillTest = z.infer<typeof skillTestSchema>;
