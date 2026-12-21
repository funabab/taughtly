import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { BrowserBudget } from './browser-budget.js';
import { NodeSqlDatabase } from './node.js';

test('caps the day, counting open sessions in full', async () => {
  const db = new NodeSqlDatabase();
  db.exec(
    readFileSync(
      join(import.meta.dirname, '../../../../infrastructure/migrations/runs/0001_run_state.sql'),
      'utf8',
    ),
  );
  const budget = new BrowserBudget(db, 100_000);
  const ref = { tenantId: 't', runId: 'r' };
  expect(await budget.reserve('a', ref, 60_000)).toBe(true);
  expect(await budget.reserve('b', ref, 60_000)).toBe(false);
  await budget.opened('a', 'provider-a');
  await budget.closed('a', 'finished');
  expect(await budget.reserve('b', ref, 60_000)).toBe(true);
  await budget.cancel('b');
  await budget.cancel('a');
  expect(await budget.daily()).toMatchObject([{ sessions: 1, openSessions: 0 }]);
  db.exec('UPDATE browser_usage SET closed_at = opened_at + 99000');
  expect(await budget.reserve('c', ref, 60_000)).toBe(false);
  db.exec('UPDATE browser_usage SET opened_at = opened_at - 86400000');
  expect(await budget.reserve('c', ref, 60_000)).toBe(true);
});
