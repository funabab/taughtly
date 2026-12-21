import type { InputProperty, InputSchema } from './record.js';

export interface InputIssue {
  input: string;
  problem: 'missing' | 'unknown' | 'wrong_type' | 'too_long';
  expected?: string;
}

const MAX_TEXT_LENGTH = 2000;

function isDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  // Date rolls 30 February over to March, so compare it with what was given.
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

function matches(value: unknown, property: InputProperty): boolean {
  switch (property.type) {
    case 'string':
      return (
        typeof value === 'string' &&
        value.trim() !== '' &&
        (property.format !== 'date' || isDate(value))
      );
    case 'integer':
      return Number.isSafeInteger(value);
    case 'number':
      return Number.isFinite(value);
    case 'boolean':
      return typeof value === 'boolean';
  }
}

/** Checks agent-supplied values. Values are never coerced or defaulted, only accepted or reported. */
export function validateInputs(
  schema: InputSchema,
  values: Readonly<Record<string, unknown>>,
): InputIssue[] {
  const issues: InputIssue[] = [];
  for (const input of Object.keys(values)) {
    if (!Object.hasOwn(schema.properties, input)) issues.push({ input, problem: 'unknown' });
  }
  for (const [input, property] of Object.entries(schema.properties)) {
    const value = Object.hasOwn(values, input) ? values[input] : undefined;
    const expected = property.format === 'date' ? 'date as YYYY-MM-DD' : property.type;
    if (value === undefined || value === null || value === '') {
      if (schema.required.includes(input)) issues.push({ input, problem: 'missing', expected });
    } else if (!matches(value, property)) {
      issues.push({ input, problem: 'wrong_type', expected });
    } else if (typeof value === 'string' && value.length > MAX_TEXT_LENGTH) {
      issues.push({
        input,
        problem: 'too_long',
        expected: `at most ${MAX_TEXT_LENGTH} characters`,
      });
    }
  }
  return issues;
}
