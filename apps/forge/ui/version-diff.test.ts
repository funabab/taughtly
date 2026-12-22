import type { NewSkillContract } from '@taughtly/contracts';
import { describe, expect, it } from 'vitest';
import { fromContract, sampleDraft, toContract, withKept } from './skill-draft.js';
import { diffContracts } from './version-diff.js';

function sample(): NewSkillContract {
  const built = toContract(sampleDraft());
  if (!built.ok) throw new Error(JSON.stringify(built.errors));
  return built.contract;
}

describe('opening a saved skill in the form', () => {
  it('gives back the same contract when nothing is changed', () => {
    const contract = sample();
    const { draft, kept } = fromContract(contract);
    const rebuilt = toContract(draft);
    if (!rebuilt.ok) throw new Error(JSON.stringify(rebuilt.errors));
    expect(withKept(rebuilt.contract, kept)).toEqual(contract);
  });

  it('keeps what the form does not show, while it still fits', () => {
    const contract: NewSkillContract = {
      ...sample(),
      lookup_requests: [{ method: 'POST', path: '/orders/search' }],
      input_schema: {
        ...sample().input_schema,
        properties: {
          order_number: { type: 'string', title: 'Order number', description: 'Like PO-1001' },
        },
      },
      assertions: [
        ...sample().assertions,
        { op: 'one_of', value: { ref: 'output.delivery_status' }, allowed: ['Delayed', 'Sent'] },
      ],
    };
    const { draft, kept } = fromContract(contract);
    const rebuilt = toContract(draft);
    if (!rebuilt.ok) throw new Error(JSON.stringify(rebuilt.errors));
    expect(withKept(rebuilt.contract, kept)).toEqual(contract);

    // Dropping the result drops its check. Another website drops the reviewed POST lookup.
    const changed = toContract({
      ...draft,
      site: 'https://other.example',
      results: draft.results.filter(({ title }) => title !== 'Delivery status'),
    });
    if (!changed.ok) throw new Error(JSON.stringify(changed.errors));
    const merged = withKept(changed.contract, kept);
    expect(merged.assertions.some(({ op }) => op === 'one_of')).toBe(false);
    expect(merged.lookup_requests).toBeUndefined();
  });
});

describe('comparing versions', () => {
  it('finds nothing between equal versions', () => {
    expect(diffContracts(sample(), sample())).toEqual([]);
  });

  it('names each change in plain words', () => {
    const before = sample();
    const { draft } = fromContract(before);
    const [open, fill, click] = draft.steps;
    if (!open || !fill || !click) throw new Error('The sample has three steps');
    const built = toContract({
      ...draft,
      title: 'Order status and date',
      steps: [open, fill, { ...click, locator: { by: 'button', text: 'Search' } }],
      results: draft.results.filter(({ title }) => title !== 'Expected delivery'),
    });
    if (!built.ok) throw new Error(JSON.stringify(built.errors));
    expect(diffContracts(before, built.contract)).toEqual([
      {
        part: 'Name',
        kind: 'changed',
        subject: 'Name',
        before: 'Check supplier order status',
        after: 'Order status and date',
      },
      {
        part: 'Steps',
        kind: 'removed',
        subject: 'Step 3',
        before: 'Click the “Find order” button',
      },
      { part: 'Steps', kind: 'added', subject: 'Step 3', after: 'Click the “Search” button' },
      {
        part: 'Results',
        kind: 'removed',
        subject: 'Expected delivery',
        before: 'text, required, read from the element with test ID “order-expected”',
      },
      {
        part: 'Checks',
        kind: 'removed',
        subject: 'Check',
        before: 'the output “Expected delivery” must be found',
      },
    ]);
  });

  it('shows a changed input type and label', () => {
    const before = sample();
    const after: NewSkillContract = {
      ...before,
      input_schema: {
        ...before.input_schema,
        properties: { order_number: { type: 'integer', title: 'PO number' } },
      },
    };
    expect(diffContracts(before, after)).toContainEqual({
      part: 'Inputs',
      kind: 'changed',
      subject: 'PO number',
      before: '“Order number”: text, required',
      after: '“PO number”: whole number, required',
    });
  });
});
