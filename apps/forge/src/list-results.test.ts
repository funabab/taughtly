import type { ResultComment, RunResult, RunView } from '@taughtly/contracts';
import { expect, it, vi } from 'vitest';

vi.mock('@forge/api', () => ({ default: {}, route: String.raw }));
const { judgeTest, toAnswer } = await import('./registry/runs.js');
const { toCommentBody, toRequestCommentBody } = await import('./work-items.js');

const rows = [
  { order_number: 'PO-3003', status: 'Delayed', items: 7 },
  { order_number: 'PO-4117', status: 'Delayed', items: 4 },
  { order_number: 'PO-4131', status: 'Delayed|*[x](https://evil.example)*' },
];
const result: RunResult = {
  outcome: 'completed',
  output: { orders: rows },
  evidence: {
    source_url: 'https://supplier.example/order-list',
    observed_at: '2026-12-22T13:05:00.000Z',
    checks: [],
    rows_on_page: { orders: 3 },
  },
};
const labels = {
  titles: { orders: 'Delayed orders' },
  columns: { orders: { order_number: 'Order number', status: 'Delivery status', items: 'Items' } },
};
const view = (output: RunResult): RunView => ({
  run_id: 'r1',
  skill_id: 's',
  version_id: 'v',
  contract_hash: 'h',
  status: 'succeeded',
  finished: true,
  result: output,
  error: null,
  proof: null,
  proof_before: null,
  created_at: '',
  updated_at: '',
});

it('passes a list test on the row count and a known row with only some columns', () => {
  expect(
    judgeTest(view(result), {
      orders: { count: 3, rows: [{ order_number: 'PO-4117', items: 4 }] },
    }),
  ).toEqual({ verdict: 'passed', problems: [] });
});

it('fails a list test on a wrong count or a row that is not there', () => {
  expect(
    judgeTest(view(result), {
      orders: { count: 4, rows: [{ order_number: 'PO-4117', items: 5 }] },
    }),
  ).toEqual({
    verdict: 'failed',
    problems: [
      { field: 'orders', message: 'expected 4 rows, but found 3' },
      { field: 'orders', message: 'expected a row with “PO-4117”, “5”, but no row has them' },
    ],
  });
});

it('counts the rows the page showed, not only the rows that were kept', () => {
  const capped = { ...result, evidence: { ...result.evidence, rows_on_page: { orders: 73 } } };
  expect(judgeTest(view(capped), { orders: { count: 73, rows: [] } })?.verdict).toBe('passed');
});

it('answers with a line holding the source, time and proof, then a Markdown table', () => {
  const proof = { url: 'https://runs.example/v1/proofs/abc', expires_at: '' };
  expect(toAnswer(result, labels, proof)).toBe(
    [
      'Delayed orders: 3 rows (read from https://supplier.example/order-list at 2026-12-22 13:05 UTC) Proof: https://runs.example/v1/proofs/abc',
      '',
      '| Order number | Delivery status | Items |',
      '| --- | --- | --- |',
      '| PO-3003 | Delayed | 7 |',
      '| PO-4117 | Delayed | 4 |',
      '| PO-4131 | Delayed\\|\\*\\[x\\](https://evil.example)\\* | – |',
    ].join('\n'),
  );
});

it('shows a short table in the answer and says how many rows there are', () => {
  const many = Array.from({ length: 50 }, (_, i) => ({ order_number: `PO-${i}` }));
  const answer = toAnswer(
    {
      ...result,
      output: { orders: many },
      evidence: { ...result.evidence, rows_on_page: { orders: 73 } },
    },
    labels,
  );
  expect(answer).toContain('Delayed orders: the first 50 of 73 rows (read from');
  expect(answer.split('\n').filter((line) => line.startsWith('| PO-'))).toHaveLength(20);
  expect(answer).toContain('Showing 20 of 73 rows. The result holds the first 50.');
});

it('answers an empty list with no table', () => {
  const empty = {
    ...result,
    output: { orders: [] },
    evidence: { ...result.evidence, rows_on_page: { orders: 0 } },
  };
  expect(toAnswer(empty, labels)).toBe(
    'Delayed orders: 0 rows (read from https://supplier.example/order-list at 2026-12-22 13:05 UTC)',
  );
});

const comment: ResultComment = { skillName: 'Orders by status', runId: 'r1', result, ...labels };

it('writes a list into the Jira note as a real table of plain text', () => {
  const body = toCommentBody(comment);
  const table = body.content.find((node) => (node as { type: string }).type === 'table') as {
    content: { content: { type: string; content: { content: { text: string }[] }[] }[] }[];
  };
  const cells = table.content.map((row) =>
    row.content.map((cell) => `${cell.type}:${cell.content[0]?.content[0]?.text}`),
  );
  expect(cells[0]).toEqual([
    'tableHeader:Order number',
    'tableHeader:Delivery status',
    'tableHeader:Items',
  ]);
  expect(cells[3]).toEqual([
    'tableCell:PO-4131',
    'tableCell:Delayed|*[x](https://evil.example)*',
    'tableCell:–',
  ]);
  // Website text never gets a mark such as a link.
  expect(JSON.stringify(table)).not.toContain('"marks"');
});

it('writes a padded text table inside noformat for the service desk API', () => {
  const body = toRequestCommentBody({
    ...comment,
    result: {
      ...result,
      output: { orders: rows.slice(0, 2) },
      evidence: { ...result.evidence, rows_on_page: { orders: 2 } },
    },
  });
  expect(body).toContain(
    [
      'Delayed orders: 2 rows',
      'Order number | Delivery status | Items',
      '-------------+-----------------+------',
      'PO-3003      | Delayed         | 7',
      'PO-4117      | Delayed         | 4',
    ].join('\n'),
  );
  expect(body.match(/\{noformat\}/g)).toHaveLength(2);
});
