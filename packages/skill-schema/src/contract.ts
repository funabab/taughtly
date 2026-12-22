import { z } from 'zod';

/**
 * Canonical skill contract, schema version 1: the subset of docs/skill-spec.md section 7.2 that the
 * runtime can execute today. Unknown keys and operations are rejected, never ignored.
 */

const id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/);
const fieldName = z.string().regex(/^[a-z][a-z0-9_]{0,63}$/);

export const fieldSchema = z.strictObject({
  type: z.enum(['string', 'integer', 'number', 'boolean']),
  title: z.string().max(120).optional(),
  description: z.string().max(500).optional(),
  enum: z.array(z.string().max(200)).min(1).max(50).optional(),
  minLength: z.number().int().min(0).max(2000).optional(),
  maxLength: z.number().int().min(1).max(2000).optional(),
  minimum: z.number().optional(),
  maximum: z.number().optional(),
});

/** JSON Schema subset, so it can be shown to Rovo or MCP clients unchanged. */
export const objectSchema = z.strictObject({
  type: z.literal('object'),
  properties: z.record(fieldName, fieldSchema),
  required: z.array(fieldName).max(50).default([]),
  additionalProperties: z.literal(false).default(false),
});

export const locatorSchema = z.union([
  z.strictObject({
    role: z.string().max(40),
    name: z.string().max(200),
    /**
     * Tells repeated controls apart: the accessible name of the row, list item, group, region,
     * article, form, dialog or other section around the control, or the heading inside that section.
     */
    within: z.string().min(1).max(200).optional(),
  }),
  z.strictObject({ label: z.string().max(200) }),
  z.strictObject({ test_id: z.string().max(200) }),
  z.strictObject({ css: z.string().max(300) }),
]);

const refSchema = z.strictObject({
  ref: z.string().regex(/^(input|output)\.[a-z][a-z0-9_]{0,63}$/),
});
export const valueSchema = z.union([
  refSchema,
  z.strictObject({ literal: z.union([z.string().max(2000), z.number(), z.boolean()]) }),
]);

/** Opaque reference to a stored login: `login_` and 26 lowercase letters or digits. */
export const loginRefSchema = z.string().regex(/^login_[a-z0-9]{26}$/);

const nodeSchema = z.discriminatedUnion('op', [
  /** Path on the first allowed origin, or an absolute URL on any allowed origin. */
  z.strictObject({ id, op: z.literal('navigate'), path: z.string().min(1).max(2000) }),
  /**
   * Text goes into a text field. On a list, text picks the option with that exact visible label. On a
   * checkbox or switch, a boolean sets it. Anything else fails with UNSUPPORTED_OPERATION.
   */
  z.strictObject({ id, op: z.literal('fill'), locator: locatorSchema, value: valueSchema }),
  z.strictObject({
    id,
    op: z.literal('click'),
    locator: locatorSchema,
    /** What the author claims. The runtime does not rely on it to stay read-only. */
    declared_effect: z.enum(['lookup', 'navigation']),
  }),
  /**
   * Signs in with a login a site admin stored for one allowed origin (ADR 0017). The contract names the
   * login only by its opaque reference; the username and password never appear in a skill. `path` is
   * the sign-in page on that origin. The runtime finds the form, fills it, and stops for a person on
   * two-factor codes, "remember me" or single sign-on.
   */
  z.strictObject({
    id,
    op: z.literal('sign_in'),
    login_ref: loginRefSchema,
    path: z.string().min(1).max(2000),
  }),
  z.strictObject({
    id,
    op: z.literal('extract'),
    mapping: z.record(fieldName, locatorSchema),
    /** Visible only when the site says there is no matching record. A verified negative result. */
    not_found: locatorSchema.optional(),
  }),
]);

const assertionSchema = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('equal'), left: valueSchema, right: valueSchema }),
  z.strictObject({ op: z.literal('exists'), value: refSchema }),
  z.strictObject({
    op: z.literal('one_of'),
    value: refSchema,
    allowed: z.array(z.string().max(200)).min(1).max(50),
  }),
]);

export const originSchema = z.string().refine((value) => {
  try {
    const url = new URL(value);
    // Public names on the default port only: no IP addresses, localhost or internal hosts.
    const named = /^([a-z0-9-]+\.)+[a-z][a-z0-9-]*$/.test(url.hostname);
    const internal = /\.(internal|local|localhost|home\.arpa)$/.test(url.hostname);
    return url.protocol === 'https:' && url.origin === value && !url.port && named && !internal;
  } catch {
    return false;
  }
}, 'Must be an exact public https origin');

export const skillContractSchema = z
  .strictObject({
    schema_version: z.literal('1'),
    skill_id: id,
    version_id: id,
    title: z.string().min(1).max(120),
    intent: z.string().min(1).max(500),
    input_schema: objectSchema,
    output_schema: objectSchema,
    allowed_origins: z.array(originSchema).min(1).max(5),
    effect: z.literal('read_only'),
    /**
     * Pages may only send GET and HEAD. Some sites search with POST: list each such exact path on an
     * allowed origin here, after review. Any other request is blocked and fails the run.
     */
    lookup_requests: z
      .array(z.strictObject({ method: z.literal('POST'), path: z.string().regex(/^\/[^?#]*$/) }))
      .max(10)
      .optional(),
    nodes: z.array(nodeSchema).min(1).max(30),
    assertions: z.array(assertionSchema).min(1).max(30),
  })
  .superRefine((contract, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: 'custom', message });
    const inputs = Object.keys(contract.input_schema.properties);
    const outputs = Object.keys(contract.output_schema.properties);
    const mapped = contract.nodes.flatMap((n) =>
      n.op === 'extract' ? Object.keys(n.mapping) : [],
    );

    const checkRef = (value: z.infer<typeof valueSchema>) => {
      if (!('ref' in value)) return;
      const [scope, name] = value.ref.split('.') as [string, string];
      if (!(scope === 'input' ? inputs : outputs).includes(name)) fail(`Unknown ref ${value.ref}`);
    };
    for (const node of contract.nodes) if (node.op === 'fill') checkRef(node.value);
    for (const a of contract.assertions) {
      if (a.op === 'equal') {
        checkRef(a.left);
        checkRef(a.right);
      } else checkRef(a.value);
    }
    for (const name of mapped) if (!outputs.includes(name)) fail(`Unmapped output field ${name}`);
    for (const name of contract.output_schema.required) {
      if (!mapped.includes(name)) fail(`Required output ${name} is never extracted`);
    }
    for (const schema of [contract.input_schema, contract.output_schema]) {
      for (const name of schema.required) {
        if (!(name in schema.properties)) fail(`Required field ${name} has no definition`);
      }
    }
    const signIns = contract.nodes.filter((n) => n.op === 'sign_in');
    if (signIns.length > 1) fail('A skill can sign in only once');
    if (new Set(contract.nodes.map((n) => n.id)).size !== contract.nodes.length) {
      fail('Node IDs must be unique');
    }
  });

export type SkillContract = z.infer<typeof skillContractSchema>;
export type SkillNode = SkillContract['nodes'][number];
export type SkillAssertion = SkillContract['assertions'][number];
export type SkillLocator = z.infer<typeof locatorSchema>;
export type SkillValue = z.infer<typeof valueSchema>;
export type ObjectSchema = z.infer<typeof objectSchema>;
export type FieldValues = Record<string, string | number | boolean>;

/** Checks typed inputs or outputs. Returns every problem, or the validated values. */
export function validateFields(
  schema: ObjectSchema,
  values: Record<string, unknown>,
): { ok: true; values: FieldValues } | { ok: false; problems: string[] } {
  const problems: string[] = [];
  const result: FieldValues = {};
  for (const name of Object.keys(values)) {
    if (!Object.hasOwn(schema.properties, name)) problems.push(`${name}: not a known field`);
  }
  for (const [name, field] of Object.entries(schema.properties)) {
    const value = Object.hasOwn(values, name) ? values[name] : undefined;
    if (value === undefined || value === null) {
      if (schema.required.includes(name)) problems.push(`${name}: required`);
      continue;
    }
    const type = field.type === 'integer' ? 'number' : field.type;
    if (
      // The schema type is one of string, number or boolean here.
      typeof value !== type ||
      (type === 'number' && !Number.isFinite(value)) ||
      (field.type === 'integer' && !Number.isInteger(value))
    ) {
      problems.push(`${name}: expected ${field.type}`);
      continue;
    }
    if (typeof value === 'string') {
      if (field.enum && !field.enum.includes(value)) problems.push(`${name}: not an allowed value`);
      if (value.length < (field.minLength ?? 0)) problems.push(`${name}: too short`);
      if (value.length > (field.maxLength ?? 2000)) problems.push(`${name}: too long`);
    }
    if (typeof value === 'number') {
      if (value < (field.minimum ?? -Infinity)) problems.push(`${name}: too small`);
      if (value > (field.maximum ?? Infinity)) problems.push(`${name}: too large`);
    }
    result[name] = value as string | number | boolean;
  }
  return problems.length ? { ok: false, problems } : { ok: true, values: result };
}
