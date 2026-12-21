import type { FieldValues, ObjectSchema } from '@taughtly/skill-schema';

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
