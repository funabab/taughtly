// @vitest-environment happy-dom
import type { SkillRunReport } from '@taughtly/contracts';
import type { RegisteredSkill } from '@taughtly/skill-schema';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, test, vi } from 'vitest';
import type { ChangeNeeded } from '../src/registry/runs.js';
import { registry } from './api.js';
import { RunPanel } from './run-panel.js';

vi.mock('@forge/bridge', () => ({ router: { open: vi.fn() }, invoke: vi.fn() }));
vi.mock('./approvals.js', () => ({ approveChange: vi.fn(async () => 'approval-1') }));
vi.mock('./api.js', () => ({
  messageOf: (error: unknown) => String(error),
  registry: { test: vi.fn(), runApproved: vi.fn(), checkRun: vi.fn() },
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const contract = {
  title: 'Request a delivery update',
  intent: 'Asks the supplier for news on one order.',
  version_id: 'v1',
  effect: 'write',
  input_schema: { type: 'object', required: [], properties: {} },
  output_schema: {
    type: 'object',
    required: ['reference'],
    properties: { reference: { type: 'string', title: 'Reference' } },
  },
};
const skill = {
  skillId: 'delivery-update',
  status: 'draft',
  contract,
  contractHash: 'hash-1',
  test: { status: 'untested' },
} as unknown as RegisteredSkill;

const change: ChangeNeeded = {
  approvalRequired: true,
  changeId: 'change-1',
  skillName: contract.title,
  purpose: 'test',
  plan: {
    site: 'https://supplier.example',
    page: 'https://supplier.example/updates',
    fields: [{ field: 'Order number', value: 'PO-3003' }],
    button: 'Send request',
    request: { method: 'POST', url: 'https://supplier.example/updates' },
  },
  expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
  change: 'Send one delivery update request.',
  message: 'Approve it on the Test page.',
} as ChangeNeeded;

const report = {
  runId: 'run-1',
  finished: true,
  test: { verdict: 'passed', problems: [] },
  result: {
    outcome: 'ok',
    output: { reference: 'UPD-1' },
    evidence: {
      source_url: 'https://supplier.example/updates',
      observed_at: '2026-12-22T14:00:00Z',
    },
    change: { submitted: true, request: 'POST /updates' },
  },
  proof: { url: 'https://proof.example/after.jpg', expires_at: '2026-12-29T14:00:00Z' },
  proofBefore: { url: 'https://proof.example/before.jpg', expires_at: '2026-12-29T14:00:00Z' },
} as unknown as SkillRunReport;

let container: HTMLElement | undefined;
afterEach(() => {
  container?.remove();
  container = undefined;
});

async function click(name: string) {
  const button = [...(container?.querySelectorAll('button') ?? [])].find(
    (element) => element.textContent?.trim() === name,
  );
  if (!button) throw new Error(`No button "${name}"`);
  await act(async () => {
    button.click();
  });
}

test('after "Approve and send" on the Test page, the passed test shows once', async () => {
  vi.mocked(registry.test).mockResolvedValue(change);
  vi.mocked(registry.runApproved).mockResolvedValue(report);
  container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      createElement(RunPanel, {
        skill,
        examples: {},
        onPublish: async () => {},
        onClose: () => {},
      }),
    );
  });

  await click('Run test');
  await click('Approve and send');

  const text = container.textContent ?? '';
  expect(text.split('Test passed').length - 1).toBe(1);
  expect(text.split('UPD-1').length - 1).toBe(1);
  expect(container.querySelectorAll('img')).toHaveLength(2);
  // The result sits in the live status region, so a screen reader hears it.
  expect(container.querySelector('[role="status"]')?.textContent).toContain('Test passed');
  expect(text).not.toContain('Approve and send');
  await act(async () => root.unmount());
});
