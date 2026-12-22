import type { NewSkillContract } from '@taughtly/contracts';
import {
  MAX_ROWS,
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
  action: 'navigate' | 'fill' | 'click';
  /** For `navigate`: a path on the main website, or a full address on another one of the skill's. */
  path: string;
  /** Element for `fill` and `click`. */
  locator: LocatorDraft;
  /** Key of the input to use for `fill`, or undefined to use the fixed value. */
  inputKey: number | undefined;
  /** What a fixed value is: `text`, or a checkbox or switch to turn on or off. */
  fixed: 'text' | 'on' | 'off';
  text: string;
  effect: 'lookup' | 'navigation';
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
  path: action === 'navigate' ? '/' : '',
  locator: { ...emptyLocator(), by: action === 'click' ? 'button' : 'label' },
  inputKey: undefined,
  fixed: 'text',
  text: '',
  effect: 'lookup',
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

  if (steps[0]?.action !== 'navigate') errors.steps = 'Start with a step that opens a page.';
  for (const { key, action, path, locator, inputKey, fixed, text } of steps) {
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
    const locator = toLocator(step.locator);
    if (step.action === 'click') {
      return { id, op: 'click', locator, declared_effect: step.effect };
    }
    const literal = step.fixed === 'text' ? step.text : step.fixed === 'on';
    const value = step.inputKey === undefined ? { literal } : inputRef(step.inputKey);
    return { id, op: 'fill', locator, value };
  });
  const shared = {
    schema_version: '1' as const,
    title: draft.title.trim(),
    intent: draft.intent.trim(),
    input_schema: describe(inputs),
    allowed_origins: origins,
    effect: 'read_only' as const,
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
