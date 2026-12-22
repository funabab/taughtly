import type { NewSkillContract } from '@taughtly/contracts';
import type { SkillContract, SkillLocator, SkillNode } from '@taughtly/skill-schema';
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
  /** `submit` sends the skill's one change, after a person approves it for that run (ADR 0015). */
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
export interface SkillDraft {
  title: string;
  intent: string;
  site: string;
  /** Exact origins the skill may also open. Only recordings have them. */
  otherSites: string[];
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
  const origins = [...new Set([...(origin ? [origin] : []), ...draft.otherSites])];
  checkTitles('input', inputs, errors);
  checkTitles('result', results, errors);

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
  const submits = steps.filter(({ action, effect }) => action === 'click' && effect === 'submit');
  if (submits.length > 1)
    errors.steps = 'A skill can send only one change. Keep one sending click.';
  for (const { key, request } of submits) {
    if (!/^\/[^?#\s]*$/.test(request.trim())) {
      errors[`step-${key}-request`] = 'Enter the path the form sends to, such as /updates.';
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
    const literal = step.fixed === 'text' ? step.text : step.fixed === 'on';
    const value = step.inputKey === undefined ? { literal } : inputRef(step.inputKey);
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
  const submit = submits[0];
  return {
    ok: true,
    contract: {
      schema_version: '1',
      title: draft.title.trim(),
      intent: draft.intent.trim(),
      input_schema: describe(inputs),
      output_schema: describe(results),
      allowed_origins: origins,
      effect: submit ? 'write' : 'read_only',
      ...(submit ? { submit_request: { method: 'POST', path: submit.request.trim() } } : {}),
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
