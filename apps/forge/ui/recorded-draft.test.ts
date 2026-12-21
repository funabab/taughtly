import type { CaptureRecording } from '@taughtly/contracts';
import { compileRecording } from '@taughtly/skill-compiler';
import { skillContractSchema } from '@taughtly/skill-schema';
import { expect, it } from 'vitest';
import { describeCheck, describeProblems, fromRecording } from './recorded-draft.js';
import { toContract } from './skill-draft.js';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const page = { origin: 'https://shop.example', path: '/orders' };
const element = (role: string, name: string, more = {}) => ({ tag: 'x', role, name, ...more });

type Events = CaptureRecording['events'];
const opened = { id: uuid(1), atMs: 0, type: 'navigate', page } as const;
const typed = {
  id: uuid(2),
  atMs: 100,
  type: 'input',
  page,
  target: element('textbox', 'Order number', { fieldName: 'number' }),
  value: { state: 'text', text: 'A-1042' },
} as const;
const clicked = {
  id: uuid(3),
  atMs: 200,
  type: 'click',
  page,
  target: element('button', 'Find order', { within: 'Find an order' }),
} as const;
const marked = (n: number, name: string, text: string, atMs = 9000 + n) =>
  ({
    id: uuid(n),
    atMs,
    type: 'result',
    page,
    target: element('definition', name, { testId: `r${n}` }),
    value: { state: 'text', text },
  }) as const;

const recording = (events: Events, origins = [page.origin]): CaptureRecording => ({
  schemaVersion: 1,
  recordingId: uuid(99),
  title: 'Look up an order',
  startedAt: '2026-12-21T10:00:00.000Z',
  endedAt: '2026-12-21T10:01:00.000Z',
  origins,
  events,
  recorder: { version: '0.1.0' },
});

function open(events: Events, origins?: string[]) {
  const source = recording(events, origins);
  const compiled = compileRecording(source);
  if (compiled.status !== 'draft') throw new Error(JSON.stringify(compiled.questions));
  return { ...fromRecording(source, compiled), compiled };
}

it('fills the form so that saving gives back the compiled skill', () => {
  const other = 'https://help.example';
  const { draft, compiled } = open(
    [
      opened,
      typed,
      {
        id: uuid(4),
        atMs: 120,
        type: 'toggle',
        page,
        target: element('switch', 'Include closed'),
        checked: false,
      },
      {
        id: uuid(5),
        atMs: 140,
        type: 'select',
        page,
        target: element('combobox', 'Region'),
        value: { state: 'text', text: 'North' },
      },
      clicked,
      { id: uuid(6), atMs: 60_000, type: 'navigate', page: { origin: other, path: '/a' } },
      marked(7, 'Order number', 'A-1042', 70_000),
      marked(8, 'Status', 'Delivered', 71_000),
    ],
    [page.origin, other],
  );
  const built = toContract(draft);
  if (!built.ok) throw new Error(JSON.stringify(built.errors));
  const saved = skillContractSchema.parse({ ...built.contract, skill_id: 'a', version_id: 'v1' });
  const { nodes, allowed_origins } = compiled.draft;
  // The form renames fields after their labels and reads every result in one step.
  const renamed = JSON.stringify(nodes.slice(0, -2)).replace('input.number', 'input.order_number');
  expect(saved.nodes.slice(0, -1)).toEqual(JSON.parse(renamed));
  expect(saved.nodes.at(-1)).toMatchObject({
    op: 'extract',
    mapping: { order_number: { test_id: 'r7' }, status: { test_id: 'r8' } },
  });
  expect(saved.allowed_origins).toEqual(allowed_origins);
  expect(saved.assertions).toContainEqual({
    op: 'equal',
    left: { ref: 'output.order_number' },
    right: { ref: 'input.order_number' },
  });
});

it('asks about every open question until an edit settles it', () => {
  const { draft, checks } = open([opened, typed, clicked, marked(7, 'Status', 'Delivered')]);
  const titles = (current = draft) => checks.flatMap((c) => describeCheck(c, current)?.title ?? []);
  expect(checks.map(({ kind }) => kind)).toEqual([
    'confirm_input',
    'confirm_effect',
    'confirm_verification',
  ]);
  expect(titles()).toEqual([
    'Ask for “Order number” each time.',
    'Step 3 only reads data.',
    'Continue without proof that the right record was read.',
  ]);
  const [result] = draft.results;
  if (!result) throw new Error('no result');
  const edited = {
    ...draft,
    steps: draft.steps.slice(0, 2),
    results: [{ ...result, mustMatch: draft.inputs[0]?.key }],
  };
  expect(titles(edited)).toEqual(['Ask for “Order number” each time.']);
});

it('says when a result was marked before the last step', () => {
  const { checks, draft } = open([
    opened,
    marked(7, 'Status', 'Open', 150),
    clicked,
    marked(8, 'Total', '5'),
  ]);
  const early = checks.filter(({ kind }) => kind === 'result_order');
  expect(early.map((check) => describeCheck(check, draft)?.title)).toEqual([
    '“Status” is still on the page after the last step.',
  ]);
});

it('explains why a recording has no draft', () => {
  const source = recording([opened, { ...clicked, target: element('button', 'Delete order') }]);
  const compiled = compileRecording(source);
  expect(compiled.status).toBe('needs_answers');
  expect(describeProblems(source, compiled.questions).blocking.map(({ title }) => title)).toEqual([
    '“Delete order” looks like it changes data',
    'No result was marked',
  ]);
});

it('keeps the typed value as an example outside the saved skill', () => {
  const example = (text: string) => {
    const { draft, samples } = open([
      opened,
      { ...typed, value: { state: 'text', text } },
      clicked,
      marked(7, 'Status', 'Delivered'),
    ]);
    expect(JSON.stringify(toContract(draft))).not.toContain(text);
    return Object.values(samples);
  };
  expect(example('A-1042')).toEqual(['A-1042']);
  expect(example('[email]')).toEqual([]);
});
