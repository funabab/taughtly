import type { ResultComment, RunResult } from '@taughtly/contracts';
import type { OutputSchema, Row, Scalar } from '@taughtly/skill-schema';

/** Labels for every result, and for the columns of each list result. */
export function outputTitles(schema: OutputSchema | undefined) {
  const fields = Object.entries(schema?.properties ?? {});
  const titles = Object.fromEntries(fields.map(([name, { title }]) => [name, title ?? name]));
  const columns = Object.fromEntries(
    fields.flatMap(([name, field]) =>
      field.type === 'array'
        ? [
            [
              name,
              Object.fromEntries(
                Object.entries(field.items.properties).map(([column, { title }]) => [
                  column,
                  title ?? column,
                ]),
              ),
            ],
          ]
        : [],
    ),
  );
  return { titles, columns };
}

export interface ResultTable {
  name: string;
  title: string;
  headings: string[];
  /** Cells in the order of the headings. An empty cell is an empty string. */
  rows: string[][];
  /** Rows the page showed, which is more than `rows` when the run kept only the first ones. */
  total: number;
}

const show = (value: Scalar | undefined) =>
  value === undefined ? '' : value === true ? 'Yes' : value === false ? 'No' : String(value);

/** Splits a result into its single values and its tables, with labels. */
export function splitResult(
  { output, evidence }: Pick<RunResult, 'output' | 'evidence'>,
  { titles, columns = {} }: Pick<ResultComment, 'titles' | 'columns'>,
) {
  const values: [string, string][] = [];
  const tables: ResultTable[] = [];
  for (const [name, value] of Object.entries(output ?? {})) {
    const title = titles[name] ?? name;
    if (!Array.isArray(value)) {
      values.push([title, show(value)]);
      continue;
    }
    const rows = value as Row[];
    const known = columns[name] ?? {};
    // Columns the skill names, in its order, then any the rows have that it does not label.
    const keys = [...new Set([...Object.keys(known), ...rows.flatMap((row) => Object.keys(row))])];
    tables.push({
      name,
      title,
      headings: keys.map((key) => known[key] ?? key),
      rows: rows.map((row) => keys.map((key) => show(row[key]))),
      total: Math.max(evidence.rows_on_page?.[name] ?? rows.length, rows.length),
    });
  }
  return { values, tables };
}

/** "4 rows", or "the first 50 of 73 rows" when the run kept only some. */
export function rowCount({ rows, total }: ResultTable): string {
  if (total > rows.length) return `the first ${rows.length} of ${total} rows`;
  return total === 1 ? '1 row' : `${total} rows`;
}
