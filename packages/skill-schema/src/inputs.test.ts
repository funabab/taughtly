import { expect, it } from 'vitest';
import { inputSchemaSchema, validateInputs } from './index.js';

const schema = inputSchemaSchema.parse({
  type: 'object',
  additionalProperties: false,
  required: ['due'],
  properties: {
    due: { type: 'string', format: 'date', title: 'Due date' },
    count: { type: 'integer', title: 'Count' },
    urgent: { type: 'boolean', title: 'Urgent' },
  },
});

it('accepts valid values and leaves optional inputs out', () => {
  expect(validateInputs(schema, { due: '2028-02-29', count: 2, urgent: false })).toEqual([]);
  expect(validateInputs(schema, { due: '2026-12-21' })).toEqual([]);
});

it.each([
  [{ due: '2026-02-30' }, 'wrong_type'],
  [{ due: '2026-12-21', count: '2' }, 'wrong_type'],
  [{ due: '2026-12-21', count: 1.5 }, 'wrong_type'],
  [{ due: '2026-12-21', extra: 1 }, 'unknown'],
  [{ due: null }, 'missing'],
  [{}, 'missing'],
])('reports %j as %s', (values, problem) => {
  expect(validateInputs(schema, values)).toMatchObject([{ problem }]);
});

it('refuses a required input that is not defined', () => {
  expect(inputSchemaSchema.safeParse({ ...schema, required: ['ghost'] }).success).toBe(false);
});
