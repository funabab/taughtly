import type { NewSkillContract } from '@taughtly/contracts';
import type { SkillContract, SkillLocator, SkillNode } from '@taughtly/skill-schema';
import { isPublicSite } from '../src/registry/sites.js';

export type FieldType = 'string' | 'integer' | 'number' | 'boolean';
export type LocatorKind = 'label' | 'button' | 'link' | 'test_id' | 'css';

export interface LocatorDraft {
  by: LocatorKind;
  text: string;
}
export interface InputDraft {
  key: number;
  title: string;
  type: FieldType;
  required: boolean;
}
export interface StepDraft {
  key: number;
  action: 'navigate' | 'fill' | 'click';
  /** Page path for `navigate`. */
  path: string;
  /** Element for `fill` and `click`. */
  locator: LocatorDraft;
  /** Key of the input to type for `fill`, or undefined to type `text`. */
  inputKey: number | undefined;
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
export interface SkillDraft {
  title: string;
  intent: string;
  site: string;
  inputs: InputDraft[];
  steps: StepDraft[];
  results: ResultDraft[];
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
});
export const newStep = (key: number, action: StepDraft['action']): StepDraft => ({
  key,
  action,
  path: action === 'navigate' ? '/' : '',
  locator: { ...emptyLocator(), by: action === 'click' ? 'button' : 'label' },
  inputKey: undefined,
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

function toLocator({ by, text }: LocatorDraft): SkillLocator {
  const value = text.trim();
  switch (by) {
    case 'label':
      return { label: value };
    case 'button':
    case 'link':
      return { role: by, name: value };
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
  prefix: 'input' | 'result',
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

const describe = (fields: { title: string; type: FieldType; required: boolean }[]) => ({
  type: 'object' as const,
  additionalProperties: false as const,
  required: fields.filter(({ required }) => required).map(({ title }) => toFieldName(title)),
  properties: Object.fromEntries(
    fields.map(({ title, type }) => [toFieldName(title), { type, title: title.trim() }]),
  ),
});

/** Builds the canonical contract, or explains every field that still needs attention. */
export function toContract(
  draft: SkillDraft,
): { ok: true; contract: NewSkillContract } | { ok: false; errors: DraftErrors } {
  const { inputs, steps, results, notFound } = draft;
  const errors: DraftErrors = {};
  if (draft.title.trim().length < 3) errors.title = 'Enter a name with at least 3 characters.';
  if (draft.intent.trim().length < 10) {
    errors.intent = 'Describe the purpose in at least 10 characters.';
  }
  const origin = toOrigin(draft.site);
  if (!origin) errors.site = 'Enter a public https address, such as https://supplier.example.';
  checkTitles('input', inputs, errors);
  checkTitles('result', results, errors);

  if (steps[0]?.action !== 'navigate') errors.steps = 'Start with a step that opens a page.';
  for (const { key, action, path, locator, inputKey, text } of steps) {
    if (action === 'navigate') {
      if (!/^\/(?!\/)/.test(path.trim())) {
        errors[`step-${key}-path`] = 'Enter a path that starts with one /, such as /orders.';
      }
      continue;
    }
    if (!locator.text.trim()) errors[`step-${key}-locator`] = 'Say which element to use.';
    if (action === 'fill' && inputKey === undefined && !text) {
      errors[`step-${key}-value`] = 'Choose an input or enter the text to type.';
    }
  }
  if (results.length === 0) errors.results = 'Add at least one result to read from the page.';
  else if (!results.some(({ required }) => required)) {
    errors.results = 'Mark at least one result as required, so a run can be checked.';
  }
  for (const { key, locator } of results) {
    if (!locator.text.trim()) errors[`result-${key}-locator`] = 'Say where the result appears.';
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
    const value = step.inputKey === undefined ? { literal: step.text } : inputRef(step.inputKey);
    return { id, op: 'fill', locator, value };
  });
  nodes.push({
    id: `s${steps.length + 1}`,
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
  return {
    ok: true,
    contract: {
      schema_version: '1',
      title: draft.title.trim(),
      intent: draft.intent.trim(),
      input_schema: describe(inputs),
      output_schema: describe(results),
      allowed_origins: [origin],
      effect: 'read_only',
      nodes,
      assertions,
    },
  };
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
    site: 'https://taughtly-dev-portal.cskwasu2019.workers.dev',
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
