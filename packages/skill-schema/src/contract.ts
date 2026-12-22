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

/** A run keeps at most this many rows of a list, whatever the page shows (ADR 0015). */
export const MAX_ROWS = 50;
export const MAX_COLUMNS = 20;

/**
 * A result that is a list of rows, such as the orders in a table. Each row has the same typed
 * columns. Still JSON Schema, so Rovo and MCP clients see an array of objects.
 */
export const listFieldSchema = z.strictObject({
  type: z.literal('array'),
  title: z.string().max(120).optional(),
  description: z.string().max(500).optional(),
  /** Rows kept, at most MAX_ROWS. Missing means MAX_ROWS. */
  maxItems: z.number().int().min(1).max(MAX_ROWS).optional(),
  /**
   * Every column once, in the order people see them. Stores may not keep the order of object
   * keys, so tables, answers and the form use this. Missing means the order of `items.properties`.
   */
  column_order: z.array(fieldName).max(MAX_COLUMNS).optional(),
  items: z.strictObject({
    type: z.literal('object'),
    properties: z.record(fieldName, fieldSchema).refine((columns) => {
      const count = Object.keys(columns).length;
      return count >= 1 && count <= MAX_COLUMNS;
    }, `A list needs 1 to ${MAX_COLUMNS} columns`),
    required: z.array(fieldName).max(MAX_COLUMNS).default([]),
    additionalProperties: z.literal(false).default(false),
  }),
});

/** Results: single values, lists of rows, or both. Inputs are always single values. */
export const outputSchema = objectSchema.extend({
  properties: z.record(fieldName, z.union([fieldSchema, listFieldSchema])),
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
const outputRefSchema = z.strictObject({
  ref: z.string().regex(/^output\.[a-z][a-z0-9_]{0,63}$/),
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
    /**
     * What the author claims. The runtime does not rely on it to stay read-only. `submit` sends the
     * skill's one declared change (ADR 0016): only a `write` skill has it, exactly once.
     */
    declared_effect: z.enum(['lookup', 'navigation', 'submit']),
  }),
  /**
   * Signs in with a login a site admin stored for one allowed origin (ADR 0018). The contract names the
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
  /**
   * Reads the rows of one table or list into a list result. A table's columns are found by their
   * heading, or by position counted from 1. Each item of a list is one row with one column.
   */
  z.strictObject({
    id,
    op: z.literal('extract_list'),
    field: fieldName,
    /** The table or list. It must match exactly one element. */
    locator: locatorSchema,
    columns: z.record(
      fieldName,
      z.union([
        z.strictObject({ header: z.string().min(1).max(200) }),
        z.strictObject({ position: z.number().int().min(1).max(MAX_COLUMNS) }),
      ]),
    ),
    /** Visible only when the site says the list is empty. The result is then a list with no rows. */
    empty: locatorSchema.optional(),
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
  /**
   * Every row of a list has this value in one column, such as the status that was asked for. Proves
   * the page shows the list that was asked for. A list with no rows passes.
   */
  z.strictObject({
    op: z.literal('every_row'),
    list: outputRefSchema,
    column: fieldName,
    equals: valueSchema,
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
    output_schema: outputSchema,
    allowed_origins: z.array(originSchema).min(1).max(5),
    /**
     * `read_only`: pages may only read. `write`: the skill sends one declared change, and only after a
     * person approved that exact change for that one run (ADR 0016).
     */
    effect: z.enum(['read_only', 'write']),
    /**
     * Required for a `write` skill, and only for one: the one request its submit button may send. The
     * method is POST and the path is exact, on the first allowed origin.
     */
    submit_request: z
      .strictObject({
        method: z.literal('POST'),
        path: z
          .string()
          .regex(/^\/[^?#]*$/)
          .max(300),
      })
      .optional(),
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
    const fields = contract.output_schema.properties;
    const lists = Object.keys(fields).filter((name) => fields[name]?.type === 'array');
    const outputs = Object.keys(fields).filter((name) => !lists.includes(name));
    const mapped = contract.nodes.flatMap((n) =>
      n.op === 'extract' ? Object.keys(n.mapping) : n.op === 'extract_list' ? [n.field] : [],
    );

    /** A list can only be compared row by row, so other checks may only name single values. */
    const checkRef = (value: z.infer<typeof valueSchema>, allowList = false) => {
      if (!('ref' in value)) return;
      const [scope, name] = value.ref.split('.') as [string, string];
      const known = scope === 'input' ? inputs : [...outputs, ...(allowList ? lists : [])];
      if (!known.includes(name)) fail(`Unknown ref ${value.ref}`);
    };
    for (const node of contract.nodes) {
      if (node.op === 'fill') checkRef(node.value);
      if (node.op === 'extract') {
        for (const name of Object.keys(node.mapping)) {
          if (lists.includes(name)) fail(`List ${name} must be read with extract_list`);
        }
      }
      if (node.op === 'extract_list') {
        const list = fields[node.field];
        if (list?.type !== 'array') {
          fail(`extract_list ${node.id} must fill a list output`);
          continue;
        }
        const columns = Object.keys(node.columns);
        for (const name of columns) {
          if (!(name in list.items.properties)) fail(`Unknown column ${node.field}.${name}`);
        }
        for (const name of Object.keys(list.items.properties)) {
          if (!columns.includes(name)) fail(`Column ${node.field}.${name} is never read`);
        }
        for (const name of list.items.required) {
          if (!(name in list.items.properties)) fail(`Required column ${name} has no definition`);
        }
        const order = list.column_order;
        if (
          order &&
          (new Set(order).size !== order.length ||
            order.length !== Object.keys(list.items.properties).length ||
            order.some((name) => !(name in list.items.properties)))
        ) {
          fail(`column_order of ${node.field} must name every column once`);
        }
      }
    }
    for (const a of contract.assertions) {
      if (a.op === 'equal') {
        checkRef(a.left);
        checkRef(a.right);
      } else if (a.op === 'every_row') {
        const [, name] = a.list.ref.split('.') as [string, string];
        const list = fields[name];
        if (list?.type !== 'array') fail(`every_row needs a list, not ${a.list.ref}`);
        else if (!(a.column in list.items.properties)) fail(`Unknown column ${name}.${a.column}`);
        checkRef(a.equals);
      } else checkRef(a.value, a.op === 'exists');
    }
    for (const name of mapped) {
      if (!(name in fields)) fail(`Unmapped output field ${name}`);
    }
    const listReads = mapped.filter((name) => lists.includes(name));
    if (new Set(listReads).size !== listReads.length) fail('Each list is read by one step only');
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
    for (const problem of writeProblems(contract)) fail(problem);
  });

export type SkillContract = z.infer<typeof skillContractSchema>;
export type SkillNode = SkillContract['nodes'][number];
export type SkillAssertion = SkillContract['assertions'][number];
export type SkillLocator = z.infer<typeof locatorSchema>;
export type SkillValue = z.infer<typeof valueSchema>;
export type ObjectSchema = z.infer<typeof objectSchema>;
export type OutputSchema = z.infer<typeof outputSchema>;
export type ListField = z.infer<typeof listFieldSchema>;
type FieldSchema = z.infer<typeof fieldSchema>;
export type Scalar = string | number | boolean;
export type FieldValues = Record<string, Scalar>;
/** One row of a list result, keyed by column. An empty cell is left out. */
export type Row = FieldValues;
export type OutputValues = Record<string, Scalar | Row[]>;
/**
 * What an author knows a list shows, for a test: how many rows, and rows that must be among them.
 * A known row may give only some columns.
 */
export interface ExpectedList {
  count?: number;
  rows: Row[];
}
export type ExpectedValues = Record<string, Scalar | ExpectedList>;

/** Rows a run keeps of this list. */
export const rowLimit = (field: ListField) => Math.min(field.maxItems ?? MAX_ROWS, MAX_ROWS);

/** Single-value fields only, for code that handles each kind on its own. */
export function scalarFields(schema: OutputSchema): ObjectSchema {
  const properties = Object.fromEntries(
    Object.entries(schema.properties).flatMap(([name, field]) =>
      field.type === 'array' ? [] : [[name, field]],
    ),
  );
  return {
    ...schema,
    properties,
    required: schema.required.filter((name) => name in properties),
  };
}

export function listFields(schema: OutputSchema): [string, ListField][] {
  return Object.entries(schema.properties).flatMap(([name, field]) =>
    field.type === 'array' ? [[name, field] as [string, ListField]] : [],
  );
}

/** A list's columns in the order people see them (see `column_order`). */
export function listColumns(list: ListField): [string, FieldSchema][] {
  const { properties } = list.items;
  const order = list.column_order ?? [];
  const rest = Object.keys(properties).filter((name) => !order.includes(name));
  return [...order, ...rest].flatMap((name) => {
    const field = properties[name];
    return field ? [[name, field] as [string, FieldSchema]] : [];
  });
}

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

type ParsedContract = z.output<typeof skillContractSchema>;

/**
 * Words that mark the hard limits of a write skill (ADR 0016): no payments, no deletes, no sign-in or
 * credentials, no file uploads. Checked on field names, the button and the submit path.
 */
export const FORBIDDEN_WRITE =
  /pay|card|cvv|cvc|iban|billing|checkout|purchase|delete|remove|destroy|erase|login|log-in|log in|sign-?in|sign in|signin|password|passcode|credential|token|secret|upload|attach|file/i;

/** Every way a contract breaks the rules for write skills. Empty for a valid contract. */
export function writeProblems(contract: Omit<ParsedContract, 'skill_id' | 'version_id'>): string[] {
  const problems: string[] = [];
  const submits = contract.nodes.filter((n) => n.op === 'click' && n.declared_effect === 'submit');
  if (contract.effect === 'read_only') {
    if (contract.submit_request) problems.push('A read-only skill cannot declare a submit request');
    if (submits.length) problems.push('A read-only skill cannot have a submit step');
    return problems;
  }
  if (!contract.submit_request) problems.push('A write skill must declare its submit request');
  if (submits.length !== 1) problems.push('A write skill must have exactly one submit step');
  const navigations = contract.nodes.filter((n) => n.op === 'navigate');
  if (navigations.length !== 1 || contract.nodes[0]?.op !== 'navigate') {
    problems.push('A write skill must open exactly one page, as its first step');
  }
  const submitAt = contract.nodes.findIndex(
    (n) => n.op === 'click' && n.declared_effect === 'submit',
  );
  if (submitAt >= 0) {
    const before = contract.nodes.slice(0, submitAt);
    if (before.some((n) => n.op === 'click' || n.op === 'extract')) {
      problems.push('Before the submit step, a write skill may only open its page and fill fields');
    }
    if (contract.nodes.slice(submitAt + 1).some((n) => n.op !== 'extract')) {
      problems.push('After the submit step, a write skill may only read the confirmation');
    }
    const submit = contract.nodes[submitAt];
    if (submit?.op === 'click' && FORBIDDEN_WRITE.test(locatorText(submit.locator))) {
      problems.push('The submit button looks like a payment, delete, sign-in or upload');
    }
  }
  if (contract.submit_request && FORBIDDEN_WRITE.test(contract.submit_request.path)) {
    problems.push('The submit request looks like a payment, delete, sign-in or upload');
  }
  for (const node of contract.nodes) {
    if (node.op === 'fill' && FORBIDDEN_WRITE.test(locatorText(node.locator))) {
      problems.push(
        `The field ${locatorText(node.locator)} looks like a payment, sign-in or upload`,
      );
    }
  }
  for (const [name, field] of Object.entries(contract.input_schema.properties)) {
    if (FORBIDDEN_WRITE.test(`${name} ${field.title ?? ''}`)) {
      problems.push(`The input ${name} looks like a payment, credential or file`);
    }
  }
  // A skill that sends a change never uses a stored login (ADR 0018, safety rule 5).
  if (contract.nodes.some((n) => n.op === 'sign_in')) {
    problems.push('A skill that sends a change cannot sign in');
  }
  if ((contract.lookup_requests ?? []).length) {
    problems.push('A write skill cannot also declare lookup requests');
  }
  return problems;
}

/** The words a person would use for an element. */
export function locatorText(locator: SkillLocator): string {
  if ('label' in locator) return locator.label;
  if ('role' in locator) return locator.name;
  if ('test_id' in locator) return locator.test_id;
  return locator.css;
}

/** The exact change a write skill will make with these inputs. Shown before, and hashed. */
export interface ChangePlan {
  /** Origin and path of the page with the form. */
  site: string;
  page: string;
  fields: { field: string; value: string | number | boolean }[];
  /** The button's words. */
  button: string;
  request: { method: 'POST'; url: string };
}

/**
 * Works out the change from the contract and the inputs alone, so the Forge app, the approval and the
 * runtime all derive the same plan. Null for a read-only skill. Inputs must already be validated.
 */
export function planChange(contract: SkillContract, inputs: FieldValues): ChangePlan | null {
  if (contract.effect !== 'write' || !contract.submit_request) return null;
  const origin = contract.allowed_origins[0] ?? '';
  const open = contract.nodes.find((n) => n.op === 'navigate');
  const page = open ? new URL(open.path, origin) : new URL(origin);
  const fields = contract.nodes.flatMap((node) => {
    if (node.op !== 'fill') return [];
    const value =
      'literal' in node.value ? node.value.literal : inputs[node.value.ref.slice('input.'.length)];
    return value === undefined ? [] : [{ field: locatorText(node.locator), value }];
  });
  const submit = contract.nodes.find((n) => n.op === 'click' && n.declared_effect === 'submit');
  return {
    site: page.origin,
    page: page.origin + page.pathname,
    fields,
    button: submit?.op === 'click' ? locatorText(submit.locator) : '',
    request: { method: 'POST', url: origin + contract.submit_request.path },
  };
}

/** How long a person's approval of one change stays usable. */
export const APPROVAL_TTL_MS = 15 * 60_000;

/** What an approval is bound to. Any difference at run time means a different hash. */
export interface ApprovalSubject {
  contractHash: string;
  versionId: string;
  inputs: FieldValues;
  plan: ChangePlan;
  approverAccountId: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Checks the results of a run: single values as validateFields does, and every row of a list. */
export function validateOutput(
  schema: OutputSchema,
  values: Record<string, unknown>,
): { ok: true; values: OutputValues } | { ok: false; problems: string[] } {
  const scalars = validateFields(
    scalarFields(schema),
    Object.fromEntries(
      Object.entries(values).filter(([name]) => schema.properties[name]?.type !== 'array'),
    ),
  );
  const problems = scalars.ok ? [] : [...scalars.problems];
  const result: OutputValues = scalars.ok ? { ...scalars.values } : {};
  for (const [name, field] of listFields(schema)) {
    const value = values[name];
    if (value === undefined || value === null) {
      if (schema.required.includes(name)) problems.push(`${name}: required`);
      continue;
    }
    if (!Array.isArray(value)) {
      problems.push(`${name}: expected a list`);
      continue;
    }
    if (value.length > rowLimit(field)) problems.push(`${name}: more than ${rowLimit(field)} rows`);
    const rows: Row[] = [];
    for (const [index, row] of value.entries()) {
      const checked = isRecord(row)
        ? validateFields(field.items, row)
        : { ok: false as const, problems: ['row: expected columns'] };
      if (checked.ok) rows.push(checked.values);
      else
        problems.push(...checked.problems.map((problem) => `${name} row ${index + 1} ${problem}`));
    }
    result[name] = rows;
  }
  return problems.length ? { ok: false, problems } : { ok: true, values: result };
}

/**
 * Checks what an author expects. Single values follow the schema. For a list, `count` is the number
 * of rows, and unless it is 0 at least one known row is given. A known row may leave columns out.
 */
export function validateExpected(
  schema: OutputSchema,
  values: Record<string, unknown>,
): { ok: true; values: ExpectedValues } | { ok: false; problems: string[] } {
  const scalars = validateFields(
    scalarFields(schema),
    Object.fromEntries(
      Object.entries(values).filter(([name]) => schema.properties[name]?.type !== 'array'),
    ),
  );
  const problems = scalars.ok ? [] : [...scalars.problems];
  const result: ExpectedValues = scalars.ok ? { ...scalars.values } : {};
  for (const [name, field] of listFields(schema)) {
    const value = values[name];
    if (value === undefined || value === null) {
      if (schema.required.includes(name)) problems.push(`${name}: required`);
      continue;
    }
    if (!isRecord(value) || !Array.isArray(value.rows)) {
      problems.push(`${name}: expected a row count and known rows`);
      continue;
    }
    const { count } = value;
    if (typeof count !== 'number' || !Number.isInteger(count) || count < 0) {
      problems.push(`${name}: give the number of rows as a whole number`);
    } else if (count > 0 && value.rows.length === 0) {
      problems.push(`${name}: give at least one row you know is there`);
    }
    if (value.rows.length > rowLimit(field)) problems.push(`${name}: too many rows`);
    const rows: Row[] = [];
    const optional = { ...field.items, required: [] };
    for (const [index, row] of value.rows.entries()) {
      const checked = isRecord(row)
        ? validateFields(optional, row)
        : { ok: false as const, problems: ['row: expected columns'] };
      if (!checked.ok) {
        problems.push(...checked.problems.map((p) => `${name} row ${index + 1} ${p}`));
      } else if (Object.keys(checked.values).length === 0) {
        problems.push(`${name} row ${index + 1}: fill in at least one column`);
      } else rows.push(checked.values);
    }
    result[name] = { ...(typeof count === 'number' ? { count } : {}), rows };
  }
  return problems.length ? { ok: false, problems } : { ok: true, values: result };
}
