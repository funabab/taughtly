import type { ObjectSchema } from '@taughtly/skill-schema';
import { expect, it } from 'vitest';
import { toFieldValues } from './field-values.js';

const schema: ObjectSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['id', 'items'],
  properties: {
    id: { type: 'string' },
    items: { type: 'integer' },
    late: { type: 'boolean' },
    price: { type: 'number' },
  },
};

it('types each value and leaves out empty optional fields', () => {
  expect(toFieldValues(schema, { id: ' PO-1 ', items: '3', late: 'false', price: '' })).toEqual({
    ok: true,
    values: { id: 'PO-1', items: 3, late: false },
  });
});

it('explains every value that needs attention', () => {
  expect(toFieldValues(schema, { id: ' ', items: '1.5', price: 'cheap' })).toEqual({
    ok: false,
    errors: { id: 'Enter a value.', items: 'Enter a whole number.', price: 'Enter a number.' },
  });
});
