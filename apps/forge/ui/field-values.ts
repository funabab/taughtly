import type { ExpectedList, FieldValues, ListField, ObjectSchema } from '@taughtly/skill-schema';
import { listColumns } from '@taughtly/skill-schema';

/** What is in the form controls, keyed by field name. */
export type FieldTexts = Record<string, string>;

/** Turns form text into typed values. The server checks the same rules again. */
export function toFieldValues(
  { properties, required }: ObjectSchema,
  texts: FieldTexts,
): { ok: true; values: FieldValues } | { ok: false; errors: Record<string, string> } {
  const values: FieldValues = {};
  const errors: Record<string, string> = {};
  for (const [name, { type }] of Object.entries(properties)) {
    const text = (texts[name] ?? '').trim();
    if (!text) {
      if (required.includes(name)) errors[name] = 'Enter a value.';
    } else if (type === 'string') values[name] = text;
    else if (type === 'boolean') values[name] = text === 'true';
    else {
      const value = Number(text);
      if (!Number.isFinite(value)) errors[name] = 'Enter a number.';
      else if (type === 'integer' && !Number.isInteger(value))
        errors[name] = 'Enter a whole number.';
      else values[name] = value;
    }
  }
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, values };
}

/** Form keys for what an author knows about a list: its row count and the cells of one row. */
export const countKey = (list: string) => `${list}.count`;
export const cellKey = (list: string, column: string) => `${list}.row.${column}`;

/**
 * Turns the test form's text for a list into a row count and one known row. The count is needed,
 * and so is at least one cell of the known row, unless the list should be empty.
 */
export function toExpectedList(
  list: string,
  field: ListField,
  texts: FieldTexts,
): { ok: true; value: ExpectedList } | { ok: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const countText = (texts[countKey(list)] ?? '').trim();
  const count = Number(countText);
  if (!countText) errors[countKey(list)] = 'Enter how many rows the website shows.';
  else if (!Number.isInteger(count) || count < 0) {
    errors[countKey(list)] = 'Enter a whole number, such as 4.';
  }
  const cells: FieldTexts = Object.fromEntries(
    listColumns(field).map(([column]) => [column, texts[cellKey(list, column)] ?? '']),
  );
  const row = toFieldValues({ ...field.items, required: [] }, cells);
  if (!row.ok) {
    for (const [column, message] of Object.entries(row.errors)) {
      errors[cellKey(list, column)] = message;
    }
  } else if (count > 0 && Object.keys(row.values).length === 0) {
    const first = listColumns(field)[0]?.[0] ?? '';
    errors[cellKey(list, first)] = 'Fill in at least one column of a row you know is there.';
  }
  if (Object.keys(errors).length > 0 || !row.ok) return { ok: false, errors };
  const rows = Object.keys(row.values).length > 0 ? [row.values] : [];
  return { ok: true, value: { count, rows } };
}
