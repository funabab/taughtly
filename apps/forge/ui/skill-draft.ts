import type { NewSkillContract } from '@taughtly/contracts';
import {
  listColumns,
  MAX_ROWS,
  type ObjectSchema,
  type OutputSchema,
  type SkillAssertion,
  type SkillContract,
  type SkillLocator,
  type SkillNode,
} from '@taughtly/skill-schema';
import { isPublicSite } from '../src/registry/sites.js';

export type FieldType = 'string' | 'integer' | 'number' | 'boolean';
export type LocatorKind = 'label' | 'button' | 'link' | 'role' | 'test_id' | 'css';

export interface LocatorDraft {
  by: LocatorKind;
  text: string;
  /** ARIA role for `role`, such as `textbox`. */
  role?: string;
  /** Name of the surrounding section. Tells repeated buttons, links and fields apart. */
  within?: string;
}

/** Only these ways of finding an element can also name the section around it. */
export const canUseSection = (by: LocatorKind) => by === 'button' || by === 'link' || by === 'role';
export interface InputDraft {
  key: number;
  title: string;
  type: FieldType;
  required: boolean;
  /** The only values allowed, separated by commas, such as a list's options. Empty allows any. */
  choices: string;
}
export interface StepDraft {
  key: number;
  action: 'navigate' | 'fill' | 'click' | 'sign_in';
  /**
   * For `navigate`: a path on the main website, or a full address on another one of the skill's.
   * For `sign_in`: the sign-in page.
   */
  path: string;
  /** For `sign_in`: the opaque reference of a login a site admin stored (ADR 0018). */
  loginRef: string;
  /** Element for `fill` and `click`. */
  locator: LocatorDraft;
  /** Key of the input to use for `fill`, or undefined to use the fixed value. */
  inputKey: number | undefined;
  /** What a fixed value is: `text`, or a checkbox or switch to turn on or off. */
  fixed: 'text' | 'on' | 'off';
  text: string;
  /** `submit` sends the skill's one change, after a person approves it for that run (ADR 0016). */
  effect: 'lookup' | 'navigation' | 'submit';
  /** For `submit`: the exact path the form sends to with POST, such as /updates. */
  request: string;
}
export interface ResultDraft {
  key: number;
  title: string;
  type: FieldType;
  required: boolean;
  locator: LocatorDraft;
  /** Key of an input this result must equal, to prove the right record was read. */
  mustMatch: number | undefined;
}
/** One column of a list result. */
export interface ColumnDraft {
  key: number;
  title: string;
  type: FieldType;
  required: boolean;
  /** The column's heading on the page. Empty means the same as the title. */
  heading: string;
  /** Key of an input that every row must show in this column. */
  mustMatch: number | undefined;
}
/** A table or list read as rows (ADR 0015). */
export interface ListDraft {
  title: string;
  locator: LocatorDraft;
  columns: ColumnDraft[];
}
export interface SkillDraft {
  title: string;
  intent: string;
  site: string;
  /** Exact origins the skill may also open. Only recordings have them. */
  otherSites: string[];
  inputs: InputDraft[];
  steps: StepDraft[];
  results: ResultDraft[];
  /** Set when the result is a table or list instead of single values. `results` is then unused. */
  list?: ListDraft | undefined;
  /** For single values: shown when no record matches. For a list: shown when it is empty. */
  notFound: LocatorDraft;
}

/** Error messages keyed by the field they belong to, such as `title` or `step-3-locator`. */
export type DraftErrors = Record<string, string>;

export const emptyLocator = (): LocatorDraft => ({ by: 'label', text: '' });

export const newInput = (key: number): InputDraft => ({
  key,
  title: '',
  type: 'string',
  required: true,
  choices: '',
});
export const newColumn = (key: number): ColumnDraft => ({
  key,
  title: '',
  type: 'string',
  required: true,
  heading: '',
  mustMatch: undefined,
});
export const newList = (): ListDraft => ({
  title: '',
  locator: { ...emptyLocator(), by: 'test_id' },
  columns: [],
});

/** "Delivered, In transit" becomes ["Delivered", "In transit"]. */
export const toChoices = (text: string) => [
  ...new Set(
    text
      .split(',')
      .map((choice) => choice.trim())
      .filter(Boolean),
  ),
];
export const newStep = (key: number, action: StepDraft['action']): StepDraft => ({
  key,
  action,
  path: action === 'navigate' ? '/' : action === 'sign_in' ? '/sign-in' : '',
  loginRef: '',
  locator: { ...emptyLocator(), by: action === 'click' ? 'button' : 'label' },
  inputKey: undefined,
  fixed: 'text',
  text: '',
  effect: 'lookup',
  request: '',
});
export const newResult = (key: number): ResultDraft => ({
  key,
  title: '',
  type: 'string',
  required: true,
  locator: emptyLocator(),
  mustMatch: undefined,
});

/** Turns a label such as "Order ID" into the key an agent fills in, such as "order_id". */
export function toFieldName(title: string): string {
  return title
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^[^a-z]+|_+$/g, '')
    .slice(0, 64);
}

function toLocator({ by, text, role, within }: LocatorDraft): SkillLocator {
  const value = text.trim();
  const section = within?.trim() ? { within: within.trim() } : {};
  switch (by) {
    case 'label':
      return { label: value };
    case 'button':
    case 'link':
      return { role: by, name: value, ...section };
    case 'role':
      return { role: role ?? 'textbox', name: value, ...section };
    case 'test_id':
      return { test_id: value };
    case 'css':
      return { css: value };
  }
}

/** People paste whole addresses, so keep the origin and let steps name the page. */
export function toOrigin(site: string): string | undefined {
  const text = site.trim();
  const address = /^[a-z]+:\/\//i.test(text) ? text : `https://${text}`;
  if (!URL.canParse(address)) return undefined;
  const { origin } = new URL(address);
  return isPublicSite(origin) ? origin : undefined;
}

function checkTitles(
  prefix: 'input' | 'result' | 'column',
  fields: { key: number; title: string }[],
  errors: DraftErrors,
) {
  const names = new Set<string>();
  for (const { key, title } of fields) {
    const name = toFieldName(title);
    if (!name) errors[`${prefix}-${key}`] = 'Enter a label that contains a letter from A to Z.';
    else if (names.has(name)) errors[`${prefix}-${key}`] = 'Use a different label for each one.';
    names.add(name);
  }
}

const describe = (
  fields: { title: string; type: FieldType; required: boolean; choices?: string }[],
) => ({
  type: 'object' as const,
  additionalProperties: false as const,
  required: fields.filter(({ required }) => required).map(({ title }) => toFieldName(title)),
  properties: Object.fromEntries(
    fields.map(({ title, type, choices = '' }) => {
      const allowed = type === 'string' ? toChoices(choices) : [];
      return [
        toFieldName(title),
        { type, title: title.trim(), ...(allowed.length ? { enum: allowed } : {}) },
      ];
    }),
  ),
});

/** Builds the canonical contract, or explains every field that still needs attention. */
export function toContract(
  draft: SkillDraft,
): { ok: true; contract: NewSkillContract } | { ok: false; errors: DraftErrors } {
  const { inputs, steps, results, list, notFound } = draft;
  const errors: DraftErrors = {};
  if (draft.title.trim().length < 3) errors.title = 'Enter a name with at least 3 characters.';
  if (draft.intent.trim().length < 10) {
    errors.intent = 'Describe the purpose in at least 10 characters.';
  }
  const origin = toOrigin(draft.site);
  if (!origin) errors.site = 'Enter a public https address, such as https://supplier.example.';
  const origins = [...new Set([...(origin ? [origin] : []), ...draft.otherSites])];
  checkTitles('input', inputs, errors);
  for (const { key, type, choices } of inputs) {
    if (type === 'string' && toChoices(choices).some((choice) => choice.length > 200)) {
      errors[`input-${key}-choices`] = 'Keep each value under 200 characters.';
    }
  }

  if (steps[0]?.action !== 'navigate' && steps[0]?.action !== 'sign_in') {
    errors.steps = 'Start with a step that opens a page.';
  }
  if (steps.filter(({ action }) => action === 'sign_in').length > 1) {
    errors.steps = 'A skill can sign in only once.';
  }
  for (const { key, action, path, locator, inputKey, fixed, text, loginRef } of steps) {
    if (action === 'sign_in') {
      if (!/^\/(?!\/)/.test(path.trim())) {
        errors[`step-${key}-path`] = 'Enter the sign-in page path, such as /sign-in.';
      }
      if (!loginRef) errors[`step-${key}-login`] = 'Choose a stored login.';
      continue;
    }
    if (action === 'navigate') {
      const page = path.trim();
      const onOtherSite =
        page.startsWith('https://') && URL.canParse(page) && origins.includes(new URL(page).origin);
      if (!onOtherSite && !/^\/(?!\/)/.test(page)) {
        errors[`step-${key}-path`] = 'Enter a path that starts with one /, such as /orders.';
      }
      continue;
    }
    if (!locator.text.trim()) errors[`step-${key}-locator`] = 'Say which element to use.';
    if (action === 'fill' && inputKey === undefined && fixed === 'text' && !text) {
      errors[`step-${key}-value`] = 'Choose an input or enter the text to type.';
    }
  }
  const submits = steps.filter(({ action, effect }) => action === 'click' && effect === 'submit');
  if (submits.length > 1)
    errors.steps = 'A skill can send only one change. Keep one sending click.';
  // A skill that sends a change never uses a stored login (ADR 0016, ADR 0018).
  if (submits.length > 0 && steps.some(({ action }) => action === 'sign_in')) {
    errors.steps =
      'A skill that sends a change cannot sign in. Remove the sign-in step or the sending click.';
  }
  for (const { key, request } of submits) {
    if (!/^\/[^?#\s]*$/.test(request.trim())) {
      errors[`step-${key}-request`] = 'Enter the path the form sends to, such as /updates.';
    }
  }
  if (list && submits.length > 0) {
    errors.results = 'A skill that sends a change reads single results, not a table or list.';
  }
  if (list) {
    if (!toFieldName(list.title)) {
      errors['list-title'] = 'Enter a name that contains a letter from A to Z.';
    }
    if (!list.locator.text.trim()) errors['list-locator'] = 'Say where the table or list is.';
    checkTitles('column', list.columns, errors);
    if (list.columns.length === 0) errors.results = 'Add at least one column to read.';
  } else {
    checkTitles('result', results, errors);
    if (results.length === 0) errors.results = 'Add at least one result to read from the page.';
    else if (!results.some(({ required }) => required)) {
      errors.results = 'Mark at least one result as required, so a run can be checked.';
    }
    for (const { key, locator } of results) {
      if (!locator.text.trim()) errors[`result-${key}-locator`] = 'Say where the result appears.';
    }
  }
  if (Object.keys(errors).length > 0 || !origin) return { ok: false, errors };

  const inputRef = (key: number) => {
    const input = inputs.find((candidate) => candidate.key === key);
    return { ref: `input.${toFieldName(input?.title ?? '')}` };
  };
  const nodes: SkillNode[] = steps.map((step, index) => {
    const id = `s${index + 1}`;
    if (step.action === 'navigate') return { id, op: 'navigate', path: step.path.trim() };
    if (step.action === 'sign_in') {
      return { id, op: 'sign_in', login_ref: step.loginRef, path: step.path.trim() };
    }
    const locator = toLocator(step.locator);
    if (step.action === 'click') {
      return { id, op: 'click', locator, declared_effect: step.effect };
    }
    const literal = step.fixed === 'text' ? step.text : step.fixed === 'on';
    const value = step.inputKey === undefined ? { literal } : inputRef(step.inputKey);
    return { id, op: 'fill', locator, value };
  });
  const submit = submits[0];
  const shared = {
    schema_version: '1' as const,
    title: draft.title.trim(),
    intent: draft.intent.trim(),
    input_schema: describe(inputs),
    allowed_origins: origins,
    effect: submit ? ('write' as const) : ('read_only' as const),
    ...(submit ? { submit_request: { method: 'POST' as const, path: submit.request.trim() } } : {}),
  };
  const id = `s${steps.length + 1}`;
  if (list) {
    const field = toFieldName(list.title);
    nodes.push({
      id,
      op: 'extract_list',
      field,
      locator: toLocator(list.locator),
      columns: Object.fromEntries(
        list.columns.map(({ title, heading }) => [
          toFieldName(title),
          { header: heading.trim() || title.trim() },
        ]),
      ),
      ...(notFound.text.trim() ? { empty: toLocator(notFound) } : {}),
    });
    const value = { ref: `output.${field}` };
    return {
      ok: true,
      contract: {
        ...shared,
        output_schema: {
          type: 'object',
          additionalProperties: false,
          required: [field],
          properties: {
            [field]: {
              type: 'array',
              title: list.title.trim(),
              maxItems: MAX_ROWS,
              column_order: list.columns.map(({ title }) => toFieldName(title)),
              items: describe(list.columns),
            },
          },
        },
        nodes,
        assertions: [
          { op: 'exists', value },
          ...list.columns.flatMap(({ title, mustMatch }) =>
            mustMatch === undefined
              ? []
              : [
                  {
                    op: 'every_row' as const,
                    list: value,
                    column: toFieldName(title),
                    equals: inputRef(mustMatch),
                  },
                ],
          ),
        ],
      },
    };
  }
  nodes.push({
    id,
    op: 'extract',
    mapping: Object.fromEntries(
      results.map(({ title, locator }) => [toFieldName(title), toLocator(locator)]),
    ),
    ...(notFound.text.trim() ? { not_found: toLocator(notFound) } : {}),
  });
  const assertions: SkillContract['assertions'] = results.flatMap(
    ({ title, required, mustMatch }) => {
      const value = { ref: `output.${toFieldName(title)}` };
      return [
        ...(required ? [{ op: 'exists' as const, value }] : []),
        ...(mustMatch === undefined
          ? []
          : [{ op: 'equal' as const, left: value, right: inputRef(mustMatch) }]),
      ];
    },
  );
  return { ok: true, contract: { ...shared, output_schema: describe(results), nodes, assertions } };
}

/** Keys below this number belong to the sample. */
export const SAMPLE_KEYS = 100;

/** A skill for our own demo website, so anyone can try testing and publishing. */
export function sampleDraft(): SkillDraft {
  const result = (key: number, title: string, testId: string): ResultDraft => ({
    ...newResult(key),
    title,
    locator: { by: 'test_id', text: testId },
  });
  return {
    title: 'Check supplier order status',
    intent: 'Look up the delivery status of a supplier order by its order number.',
    site: 'https://supplier-demo.devfunsho.me',
    otherSites: [],
    inputs: [{ ...newInput(1), title: 'Order number' }],
    steps: [
      { ...newStep(2, 'navigate'), path: '/orders' },
      { ...newStep(3, 'fill'), locator: { by: 'label', text: 'Order number' }, inputKey: 1 },
      { ...newStep(4, 'click'), locator: { by: 'button', text: 'Find order' } },
    ],
    results: [
      { ...result(5, 'Order number', 'order-id'), mustMatch: 1 },
      result(6, 'Delivery status', 'order-status'),
      result(7, 'Expected delivery', 'order-expected'),
    ],
    notFound: { by: 'test_id', text: 'no-order' },
  };
}

/** A skill that changes data on our demo website: it asks the supplier for a delivery update. */
export function changeSampleDraft(): SkillDraft {
  return {
    title: 'Request a delivery update',
    intent: 'Ask the supplier for a delivery update on one order, with a short message.',
    site: 'https://supplier-demo.devfunsho.me',
    otherSites: [],
    inputs: [
      { ...newInput(1), title: 'Order number' },
      { ...newInput(2), title: 'Message' },
    ],
    steps: [
      { ...newStep(3, 'navigate'), path: '/updates' },
      { ...newStep(4, 'fill'), locator: { by: 'label', text: 'Order number' }, inputKey: 1 },
      { ...newStep(5, 'fill'), locator: { by: 'label', text: 'Message' }, inputKey: 2 },
      {
        ...newStep(6, 'click'),
        locator: { by: 'button', text: 'Send request' },
        effect: 'submit',
        request: '/updates',
      },
    ],
    results: [
      {
        ...newResult(7),
        title: 'Reference number',
        locator: { by: 'test_id', text: 'update-reference' },
      },
      {
        ...newResult(8),
        title: 'Order number',
        locator: { by: 'test_id', text: 'update-order' },
        mustMatch: 1,
      },
    ],
    notFound: emptyLocator(),
  };
}

/** A list skill for our own demo website: every order with one delivery status (ADR 0015). */
export function sampleListDraft(): SkillDraft {
  const column = (key: number, title: string, type: FieldType = 'string'): ColumnDraft => ({
    ...newColumn(key),
    title,
    type,
  });
  return {
    title: 'List supplier orders by status',
    intent: 'List every supplier order with one delivery status, such as all delayed orders.',
    site: 'https://supplier-demo.devfunsho.me',
    otherSites: [],
    inputs: [
      { ...newInput(1), title: 'Delivery status', choices: 'Delivered, In transit, Delayed' },
    ],
    steps: [
      { ...newStep(2, 'navigate'), path: '/order-list' },
      { ...newStep(3, 'fill'), locator: { by: 'label', text: 'Delivery status' }, inputKey: 1 },
      { ...newStep(4, 'click'), locator: { by: 'button', text: 'Show orders' } },
    ],
    results: [],
    list: {
      title: 'Orders',
      locator: { by: 'test_id', text: 'order-table' },
      columns: [
        column(5, 'Order number'),
        { ...column(6, 'Delivery status'), mustMatch: 1 },
        column(7, 'Expected delivery'),
        column(8, 'Items', 'integer'),
      ],
    },
    notFound: { by: 'test_id', text: 'no-orders' },
  };
}

export function toLocatorDraft(locator: SkillLocator): LocatorDraft {
  if ('label' in locator) return { by: 'label', text: locator.label };
  if ('test_id' in locator) return { by: 'test_id', text: locator.test_id };
  if ('css' in locator) return { by: 'css', text: locator.css };
  const { role, name, within } = locator;
  const section = within ? { within } : {};
  return role === 'button' || role === 'link'
    ? { by: role, text: name, ...section }
    : { by: 'role', role, text: name, ...section };
}

/** Parts of a contract the form does not show. An edit keeps them where they still fit. */
export interface KeptParts {
  inputFields: ObjectSchema['properties'];
  outputFields: OutputSchema['properties'];
  assertions: SkillAssertion[];
  lookupRequests: SkillContract['lookup_requests'];
  /** The main website the POST lookups were reviewed for. */
  site: string | undefined;
}

const isOutputRef = (value: { ref: string } | object, name?: string) =>
  'ref' in value && (name ? value.ref === `output.${name}` : value.ref.startsWith('output.'));

/**
 * The checks `toContract` writes itself: a required result exists, a result equals an input, or
 * every row of a list has an input's value in one column.
 */
function isFormCheck(check: SkillAssertion): boolean {
  if (check.op === 'exists') return true;
  if (check.op === 'every_row')
    return 'ref' in check.equals && check.equals.ref.startsWith('input.');
  return (
    check.op === 'equal' &&
    isOutputRef(check.left) &&
    'ref' in check.right &&
    check.right.ref.startsWith('input.')
  );
}

/** Fills the form from a saved contract, so a person can change it and save the next version. */
export function fromContract(contract: NewSkillContract): { draft: SkillDraft; kept: KeptParts } {
  let nextKey = 0;
  const inputKeys = new Map<string, number>();
  const inputs = Object.entries(contract.input_schema.properties).map(([name, field]) => {
    const key = nextKey++;
    inputKeys.set(name, key);
    return {
      ...newInput(key),
      title: field.title ?? name,
      type: field.type,
      required: contract.input_schema.required.includes(name),
      choices: field.enum?.join(', ') ?? '',
    };
  });
  const steps: StepDraft[] = [];
  const results: ResultDraft[] = [];
  let list: ListDraft | undefined;
  let notFound: LocatorDraft = { ...emptyLocator(), by: 'test_id' };
  for (const node of contract.nodes) {
    if (node.op === 'extract_list') {
      const field = contract.output_schema.properties[node.field];
      if (list || field?.type !== 'array') continue;
      if (node.empty) notFound = toLocatorDraft(node.empty);
      list = {
        title: field.title ?? node.field,
        locator: toLocatorDraft(node.locator),
        columns: listColumns(field).map(([name, column]) => {
          const title = column.title ?? name;
          const read = node.columns[name];
          const header = read && 'header' in read ? read.header : '';
          const every = contract.assertions.find(
            (check) =>
              check.op === 'every_row' &&
              isFormCheck(check) &&
              check.list.ref === `output.${node.field}` &&
              check.column === name,
          );
          const input = every?.op === 'every_row' && 'ref' in every.equals ? every.equals.ref : '';
          return {
            ...newColumn(nextKey++),
            title,
            type: column.type,
            required: field.items.required.includes(name),
            heading: header === title ? '' : header,
            mustMatch: inputKeys.get(input.replace('input.', '')),
          };
        }),
      };
      continue;
    }
    if (node.op === 'extract') {
      if (node.not_found && !notFound.text) notFound = toLocatorDraft(node.not_found);
      for (const [name, locator] of Object.entries(node.mapping)) {
        if (results.some(({ title }) => toFieldName(title) === name)) continue;
        const property = contract.output_schema.properties[name];
        const field = property?.type === 'array' ? undefined : property;
        const equal = contract.assertions.find(
          (check) => check.op === 'equal' && isFormCheck(check) && isOutputRef(check.left, name),
        );
        const input = equal?.op === 'equal' && 'ref' in equal.right ? equal.right.ref : '';
        results.push({
          ...newResult(nextKey++),
          title: field?.title ?? name,
          type: field?.type ?? 'string',
          required: contract.output_schema.required.includes(name),
          locator: toLocatorDraft(locator),
          mustMatch: inputKeys.get(input.replace('input.', '')),
        });
      }
      continue;
    }
    const step = newStep(nextKey++, node.op);
    steps.push(step);
    if (node.op === 'navigate') {
      step.path = node.path;
      continue;
    }
    if (node.op === 'sign_in') {
      step.path = node.path;
      step.loginRef = node.login_ref;
      continue;
    }
    step.locator = toLocatorDraft(node.locator);
    if (node.op === 'click') {
      step.effect = node.declared_effect;
      if (node.declared_effect === 'submit') step.request = contract.submit_request?.path ?? '';
    } else if ('ref' in node.value)
      step.inputKey = inputKeys.get(node.value.ref.split('.')[1] ?? '');
    else if (typeof node.value.literal === 'boolean')
      step.fixed = node.value.literal ? 'on' : 'off';
    else step.text = String(node.value.literal);
  }
  const [site = '', ...otherSites] = contract.allowed_origins;
  return {
    draft: {
      title: contract.title,
      intent: contract.intent,
      site,
      otherSites,
      inputs,
      steps,
      results,
      ...(list ? { list } : {}),
      notFound,
    },
    kept: {
      inputFields: contract.input_schema.properties,
      outputFields: contract.output_schema.properties,
      assertions: contract.assertions.filter((check) => !isFormCheck(check)),
      lookupRequests: contract.lookup_requests,
      site: contract.allowed_origins[0],
    },
  };
}

/** Puts back what the form does not show, for fields and checks that still exist and fit. */
export function withKept(contract: NewSkillContract, kept: KeptParts): NewSkillContract {
  const merge = <S extends ObjectSchema | OutputSchema>(
    schema: S,
    before: OutputSchema['properties'],
  ): S => ({
    ...schema,
    properties: Object.fromEntries(
      Object.entries(schema.properties).map(([name, field]) => {
        const old = before[name];
        // A field that changed type keeps nothing, since its limits may no longer make sense.
        return [name, old?.type === field.type ? { ...old, ...field } : field];
      }),
    ),
  });
  const input_schema = merge(contract.input_schema, kept.inputFields);
  const output_schema = merge(contract.output_schema, kept.outputFields);
  const known = (value: object) => {
    if (!('ref' in value) || typeof value.ref !== 'string') return true;
    const [scope, name = ''] = value.ref.split('.');
    return name in (scope === 'input' ? input_schema : output_schema).properties;
  };
  const extra = kept.assertions.filter((check) =>
    check.op === 'equal'
      ? known(check.left) && known(check.right)
      : check.op === 'every_row'
        ? known(check.list) && known(check.equals)
        : known(check.value),
  );
  const lookups = kept.lookupRequests;
  return {
    ...contract,
    input_schema,
    output_schema,
    assertions: [...contract.assertions, ...extra],
    // POST lookups were reviewed for one website, so they stay only while that website does.
    ...(lookups?.length && contract.allowed_origins[0] === kept.site
      ? { lookup_requests: lookups }
      : {}),
  };
}
