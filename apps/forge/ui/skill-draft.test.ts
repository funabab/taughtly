import { skillContractSchema } from '@taughtly/skill-schema';
import { expect, it } from 'vitest';
import {
  newInput,
  newResult,
  newStep,
  type SkillDraft,
  sampleDraft,
  toContract,
  toOrigin,
} from './skill-draft.js';

const draft = (): SkillDraft => ({
  title: 'Check supplier order status',
  intent: 'Look up the delivery status of a supplier order.',
  site: 'https://supplier.example/orders?tab=open',
  otherSites: [],
  inputs: [{ ...newInput(1), title: 'Order ID' }],
  steps: [
    { ...newStep(2, 'navigate'), path: '/orders' },
    { ...newStep(3, 'fill'), locator: { by: 'label', text: 'Order number' }, inputKey: 1 },
    { ...newStep(4, 'click'), locator: { by: 'button', text: 'Find order' } },
  ],
  results: [
    { ...newResult(5), title: 'Order ID', locator: { by: 'test_id', text: 'id' }, mustMatch: 1 },
    { ...newResult(6), title: 'Status', locator: { by: 'css', text: '.status' } },
  ],
  notFound: { by: 'test_id', text: 'no-results' },
});

it('builds a contract the canonical schema accepts', () => {
  const built = toContract(draft());
  if (!built.ok) throw new Error(JSON.stringify(built.errors));
  const parsed = skillContractSchema.parse({ ...built.contract, skill_id: 'a', version_id: 'v1' });
  expect(parsed.allowed_origins).toEqual(['https://supplier.example']);
  expect(parsed.nodes).toEqual([
    { id: 's1', op: 'navigate', path: '/orders' },
    { id: 's2', op: 'fill', locator: { label: 'Order number' }, value: { ref: 'input.order_id' } },
    {
      id: 's3',
      op: 'click',
      locator: { role: 'button', name: 'Find order' },
      declared_effect: 'lookup',
    },
    {
      id: 's4',
      op: 'extract',
      mapping: { order_id: { test_id: 'id' }, status: { css: '.status' } },
      not_found: { test_id: 'no-results' },
    },
  ]);
  expect(parsed.assertions).toContainEqual({
    op: 'equal',
    left: { ref: 'output.order_id' },
    right: { ref: 'input.order_id' },
  });
});

it('names every field that needs attention', () => {
  const broken = draft();
  broken.title = '';
  broken.site = 'http://supplier.example';
  broken.inputs = [newInput(1), { ...newInput(7), title: '123' }];
  broken.steps = [{ ...newStep(3, 'fill') }, { ...newStep(4, 'navigate'), path: '//evil.example' }];
  broken.results = [newResult(5)];
  const built = toContract(broken);
  expect(built.ok ? [] : Object.keys(built.errors).sort()).toEqual([
    'input-1',
    'input-7',
    'result-5',
    'result-5-locator',
    'site',
    'step-3-locator',
    'step-3-value',
    'step-4-path',
    'steps',
    'title',
  ]);
});

it('keeps only the origin of a public https address', () => {
  expect(toOrigin('supplier.example/a')).toBe('https://supplier.example');
  for (const site of ['', 'http://a.example', 'https://localhost', '192.168.0.1', 'a b']) {
    expect(toOrigin(site)).toBeUndefined();
  }
});

it('offers a sample that can be saved as it is', () => {
  const built = toContract(sampleDraft());
  if (!built.ok) throw new Error(JSON.stringify(built.errors));
  const ids = { skill_id: 'a', version_id: 'v1' };
  expect(skillContractSchema.safeParse({ ...built.contract, ...ids }).success).toBe(true);
});
