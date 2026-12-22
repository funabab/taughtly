import type { RunView, SkillRunReport, WorkItemPort } from '@taughtly/contracts';
import type { RegisteredSkill } from '@taughtly/skill-schema';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createFakeRunner,
  createMemoryStore,
  failed,
  orderStatusContract,
  verified,
} from './memory-store.test-helper.js';
import { createRuns } from './runs.js';
import { createRegistry } from './service.js';

const ada = { accountId: 'ada' };
const grace = { accountId: 'grace' };
const code = (value: string) =>
  expect.objectContaining({ detail: expect.objectContaining({ code: value }) });

let memory: ReturnType<typeof createMemoryStore>;
let skill: RegisteredSkill;
let addComment: ReturnType<typeof vi.fn<WorkItemPort['addComment']>>;

beforeEach(async () => {
  memory = createMemoryStore();
  addComment = vi.fn<WorkItemPort['addComment']>(async () => ({
    added: true,
    visibility: 'internal',
  }));
  skill = await createRegistry(memory.store).create(ada, { contract: orderStatusContract });
});

function setup(...answers: Partial<RunView>[]) {
  const fake = createFakeRunner(...answers);
  const registry = createRegistry(memory.store);
  const runs = createRuns({
    store: memory.store,
    registry,
    runner: fake.runner,
    workItems: { addComment },
    wait: async () => {},
  });
  return { registry, runs, ...fake };
}
const skillId = () => skill.contract.skill_id;
const testInput = (expected: object = { status: 'Delivered' }) => ({
  skillId: skillId(),
  expectedRevision: 1,
  inputs: { order_id: 'A-1' },
  expected,
});
const testOf = () => memory.records.get(skillId())?.test.status;
const publishSkill = () => memory.records.set(skillId(), { ...skill, status: 'published' });

describe('testing', () => {
  it('passes only when the site shows the expected values, and then allows publishing', async () => {
    const { runs, registry, started } = setup(verified({ status: 'Delivered' }));
    const { runId } = (await runs.test(ada, testInput())) as SkillRunReport;
    expect(testOf()).toBe('untested');
    expect((await runs.check(ada, { runId })).test).toEqual({ verdict: 'passed', problems: [] });
    expect(started[0]).toMatchObject({
      contract_hash: skill.contractHash,
      inputs: { order_id: 'A-1' },
      actor_account_id: 'ada',
    });
    const published = await registry.publish(ada, { skillId: skillId(), expectedRevision: 2 });
    expect(published.status).toBe('published');
  });

  it.each([
    ['a different value', verified({ status: 'Delayed' }), 'failed', 'failed'],
    ['nothing found', verified(null), 'failed', 'failed'],
    ['a changed website', failed('SELECTOR_CHANGED'), 'failed', 'failed'],
    ['used-up browser time', failed('BROWSER_ALLOWANCE_USED'), 'inconclusive', 'untested'],
    ['an outage', failed('PROVIDER_UNAVAILABLE'), 'inconclusive', 'untested'],
  ])('does not pass on %s', async (_, answer, verdict, saved) => {
    const { runs, registry } = setup(answer);
    const { runId } = (await runs.test(ada, testInput())) as SkillRunReport;
    expect((await runs.check(ada, { runId })).test?.verdict).toBe(verdict);
    expect(testOf()).toBe(saved);
    const revision = memory.records.get(skillId())?.revision;
    await expect(
      registry.publish(ada, { skillId: skillId(), expectedRevision: revision }),
    ).rejects.toEqual(code('TEST_REQUIRED'));
  });

  it('starts nothing without every expected result', async () => {
    const { runs, started } = setup();
    await expect(runs.test(ada, testInput({}))).rejects.toEqual(code('INPUT_REQUIRED'));
    await expect(runs.test(grace, testInput())).rejects.toEqual(code('SKILL_NOT_FOUND'));
    expect(started).toEqual([]);
  });

  it('keeps a newer test when an older one is read again', async () => {
    const { runs, answers } = setup(verified({ status: 'Delivered' }));
    const first = (await runs.test(ada, testInput())) as SkillRunReport;
    await runs.check(ada, { runId: first.runId });
    const later = '2026-12-21T13:00:00.000Z';
    const second = (await runs.test(ada, {
      ...testInput(),
      expectedRevision: 2,
    })) as SkillRunReport;
    answers[0] = { ...verified({ status: 'Delayed' }), updated_at: later };
    await runs.check(ada, { runId: second.runId });
    answers[0] = verified({ status: 'Delivered' });
    await runs.check(ada, { runId: first.runId });
    expect(testOf()).toBe('failed');
  });
});

describe('running', () => {
  it('refuses a draft, even for its owner', async () => {
    const { runs, started } = setup();
    const input = { skillId: skillId(), inputs: { order_id: 'A-1' } };
    await expect(runs.start(ada, input)).rejects.toEqual(code('TEST_REQUIRED'));
    expect(started).toEqual([]);
  });

  it('checks inputs before anything starts', async () => {
    publishSkill();
    const { runs, started } = setup();
    await expect(runs.runForAgent(ada, skillId(), undefined)).rejects.toEqual(
      code('INPUT_REQUIRED'),
    );
    for (const text of ['{"order_id":7}', '{"order_id":"A","__proto__":"x"}', '[]', 'nope']) {
      await expect(runs.runForAgent(ada, skillId(), text)).rejects.toEqual(code('INPUT_INVALID'));
    }
    expect(started).toEqual([]);
  });

  it('gives an agent the reason a run failed, with its code', async () => {
    publishSkill();
    const { runs } = setup(failed('SELECTOR_CHANGED'));
    await expect(runs.runForAgent(ada, skillId(), '{"order_id":"1001"}')).rejects.toMatchObject({
      detail: {
        code: 'SELECTOR_CHANGED',
        message: expect.stringMatching(/did not return a verified result\. Failed with/),
      },
    });
  });

  it('gives an agent a ready answer that names the source', async () => {
    publishSkill();
    const { runs } = setup(verified({ status: 'Delayed\n  late' }));
    const done = (await runs.runForAgent(ada, skillId(), '{"order_id":"A-1"}')) as SkillRunReport;
    expect(done.answer).toBe(
      'Status: Delayed late (read from https://supplier.example/orders at 2026-12-21 12:00 UTC)',
    );
    const again = await runs.checkForAgent(ada, done.runId);
    expect(again.answer).toBe(done.answer);
  });

  it('puts the proof link at the end of the answer, on the same line', async () => {
    publishSkill();
    const proof = {
      url: 'https://runs.example/v1/proofs/abc.def',
      expires_at: '2026-12-28T12:00:00.000Z',
    };
    const { runs } = setup({ ...verified({ status: 'Delayed' }), proof });
    const done = (await runs.runForAgent(ada, skillId(), '{"order_id":"A-1"}')) as SkillRunReport;
    expect(done.proof).toEqual(proof);
    expect(done.answer).toBe(
      'Status: Delayed (read from https://supplier.example/orders at 2026-12-21 12:00 UTC) Proof: https://runs.example/v1/proofs/abc.def',
    );
  });

  it('says in the answer when the website found nothing, and gives none while running', async () => {
    publishSkill();
    const nothing = (await setup(verified(null)).runs.runForAgent(
      ada,
      skillId(),
      '{"order_id":"A"}',
    )) as SkillRunReport;
    expect(nothing.answer).toBe(
      'The website reported that nothing matches (read from https://supplier.example/orders at 2026-12-21 12:00 UTC)',
    );
    const running = (await setup({ status: 'running' }).runs.runForAgent(
      ada,
      skillId(),
      '{"order_id":"A"}',
    )) as SkillRunReport;
    expect(running.finished).toBe(false);
    expect(running.answer).toBeUndefined();
  });

  it('shows a run only to the person who started it', async () => {
    publishSkill();
    const { runs } = setup(verified({ status: 'Delivered' }));
    const { runId } = (await runs.runForAgent(
      grace,
      skillId(),
      '{"order_id":"A-1"}',
    )) as SkillRunReport;
    await expect(runs.check(ada, { runId })).rejects.toEqual(code('RUN_NOT_FOUND'));
    await expect(runs.addResult(ada, { runId, issueKey: 'SUP-1' })).rejects.toEqual(
      code('RUN_NOT_FOUND'),
    );
  });
});

describe('adding a result to a work item', () => {
  const run = async (...answers: Partial<RunView>[]) => {
    publishSkill();
    const { runs } = setup(...answers);
    const input = { skillId: skillId(), inputs: { order_id: 'A-1' } };
    const { runId } = (await runs.start(ada, input)) as SkillRunReport;
    return { runs, runId };
  };

  it('passes the proof link on to the note', async () => {
    const proof = {
      url: 'https://runs.example/v1/proofs/abc.def',
      expires_at: '2026-12-28T12:00:00.000Z',
    };
    const { runs, runId } = await run({ ...verified({ status: 'Delivered' }), proof });
    await runs.addResult(ada, { runId, issueKey: 'SUP-12' });
    expect(addComment.mock.calls[0]?.[1].proof).toEqual(proof);
  });

  it('adds it once, however often it is asked', async () => {
    const { runs, runId } = await run(verified({ status: 'Delivered' }));
    const add = () => runs.addResult(ada, { runId, issueKey: 'sup-12' });
    const added = await add();
    expect(added).toMatchObject({ issueKey: 'SUP-12', runId, visibility: 'internal' });
    // Asking again must not lose or change what we said about who can see it.
    expect(await add()).toEqual(added);
    expect(addComment).toHaveBeenCalledTimes(1);
    expect(addComment.mock.calls[0]?.[1].titles).toEqual({ status: 'Status' });
    expect(addComment.mock.calls[0]?.[1].proof).toBeNull();
    await expect(runs.addResult(ada, { runId, issueKey: 'SUP-13' })).rejects.toEqual(
      code('RESOURCE_CONFLICT'),
    );
  });

  it.each([
    ['unfinished', { status: 'running' as const }],
    ['failed', failed('ASSERTION_FAILED')],
  ])('refuses a run that is %s', async (_, answer) => {
    const { runs, runId } = await run(answer);
    await expect(runs.addResult(ada, { runId, issueKey: 'SUP-12' })).rejects.toEqual(
      code('RESULT_NOT_VERIFIED'),
    );
    expect(addComment).not.toHaveBeenCalled();
  });

  it('never calls a comment internal unless Jira said so', async () => {
    const internal = await run(verified({ status: 'Delivered' }));
    const input = (runId: string) => ({ runId, issueKey: 'SUP-12' });
    expect((await internal.runs.addResult(ada, input(internal.runId))).message).toContain(
      'Customers can’t see it',
    );
    addComment.mockResolvedValueOnce({ added: true, visibility: 'unconfirmed' });
    const other = await run(verified({ status: 'Delivered' }));
    const { message } = await other.runs.addResult(ada, input(other.runId));
    expect(message).toContain('customers may be able to see it');
    expect(message).not.toContain('internal');
  });

  it('allows another try when Jira refused, but not when Jira never confirmed', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { runs, runId } = await run(verified({ status: 'Delivered' }));
    const add = () => runs.addResult(ada, { runId, issueKey: 'SUP-12' });
    addComment.mockResolvedValueOnce({ added: false });
    await expect(add()).rejects.toEqual(code('ACCESS_DENIED'));
    addComment.mockRejectedValueOnce(new Error('timeout'));
    await expect(add()).rejects.toEqual(code('UNKNOWN_OUTCOME'));
    await expect(add()).rejects.toEqual(code('UNKNOWN_OUTCOME'));
    expect(addComment).toHaveBeenCalledTimes(2);
  });
});

describe('skills that change data (ADR 0016)', () => {
  const writeContract = {
    ...orderStatusContract,
    title: 'Request a delivery update',
    input_schema: {
      type: 'object' as const,
      required: ['order_id', 'message'],
      properties: {
        order_id: { type: 'string' as const, title: 'Order number' },
        message: { type: 'string' as const, title: 'Message' },
      },
    },
    output_schema: {
      type: 'object' as const,
      required: ['reference'],
      properties: { reference: { type: 'string' as const, title: 'Reference number' } },
    },
    effect: 'write' as const,
    submit_request: { method: 'POST' as const, path: '/updates' },
    nodes: [
      { id: 's1', op: 'navigate' as const, path: '/updates' },
      {
        id: 's2',
        op: 'fill' as const,
        locator: { label: 'Order number' },
        value: { ref: 'input.order_id' },
      },
      {
        id: 's3',
        op: 'fill' as const,
        locator: { label: 'Message' },
        value: { ref: 'input.message' },
      },
      {
        id: 's4',
        op: 'click' as const,
        locator: { role: 'button', name: 'Send request' },
        declared_effect: 'submit' as const,
      },
      { id: 's5', op: 'extract' as const, mapping: { reference: { test_id: 'ref' } } },
    ],
    assertions: [{ op: 'exists' as const, value: { ref: 'output.reference' } }],
  };
  const inputs = '{"order_id":"PO-3003","message":"Any news?"}';
  let write: RegisteredSkill;
  beforeEach(async () => {
    write = await createRegistry(memory.store).create(ada, { contract: writeContract });
    memory.records.set(write.contract.skill_id, { ...write, status: 'published' });
  });

  it('an agent can only ask: it gets the exact change and nothing is run', async () => {
    const { runs, started } = setup(verified({ reference: 'UPD-1' }));
    const asked = await runs.runForAgent(ada, write.contract.skill_id, inputs);
    expect(started).toHaveLength(0);
    expect(asked).toMatchObject({ approvalRequired: true });
    expect('change' in asked && asked.change).toBe(
      'Site: https://supplier.example | Page: https://supplier.example/updates | ' +
        'Fills in: Order number: “PO-3003”; Message: “Any news?” | ' +
        'Presses: “Send request”, which sends POST /updates',
    );
    const changeId = 'changeId' in asked ? asked.changeId : '';
    expect(await runs.checkChangeForAgent(ada, changeId)).toMatchObject({ approved: false });
    // Someone else cannot see it or approve it.
    await expect(runs.checkChangeForAgent(grace, changeId)).rejects.toEqual(code('RUN_NOT_FOUND'));
    await expect(
      runs.runApproved(grace, { changeId, approvalId: crypto.randomUUID() }),
    ).rejects.toEqual(code('RUN_NOT_FOUND'));
  });

  it('the approved change runs once, with its approval, and the agent then gets the answer', async () => {
    const { runs, started } = setup({
      ...verified({ reference: 'UPD-1' }),
      proof: { url: 'https://runs.example/v1/proofs/after', expires_at: '2026-12-29T00:00:00Z' },
      proof_before: {
        url: 'https://runs.example/v1/proofs/before',
        expires_at: '2026-12-29T00:00:00Z',
      },
    });
    const asked = await runs.runForAgent(ada, write.contract.skill_id, inputs);
    const changeId = 'changeId' in asked ? asked.changeId : '';
    const approvalId = crypto.randomUUID();
    await runs.runApproved(ada, { changeId, approvalId });
    expect(started[0]).toMatchObject({
      approval_id: approvalId,
      purpose: 'use',
      trigger: 'person',
      inputs: { order_id: 'PO-3003', message: 'Any news?' },
    });
    await expect(runs.runApproved(ada, { changeId, approvalId })).rejects.toEqual(
      code('APPROVAL_INVALID'),
    );
    const answer = (await runs.checkChangeForAgent(ada, changeId)) as SkillRunReport;
    expect(answer.answer).toContain('Reference number: UPD-1');
    expect(answer.answer).toContain('Proof before: https://runs.example/v1/proofs/before');
    expect(answer.answer).toContain('Proof after: https://runs.example/v1/proofs/after');
  });

  it('an approval after 15 minutes is refused before anything runs', async () => {
    let clock = Date.parse('2026-12-22T14:00:00Z');
    const fake = createFakeRunner(verified({ reference: 'UPD-1' }));
    const runs = createRuns({
      store: memory.store,
      registry: createRegistry(memory.store),
      runner: fake.runner,
      workItems: { addComment },
      wait: async () => {},
      now: () => new Date(clock),
    });
    const asked = await runs.runForAgent(ada, write.contract.skill_id, inputs);
    clock += 15 * 60_000;
    const changeId = 'changeId' in asked ? asked.changeId : '';
    await expect(
      runs.runApproved(ada, { changeId, approvalId: crypto.randomUUID() }),
    ).rejects.toEqual(code('APPROVAL_EXPIRED'));
    expect(fake.started).toHaveLength(0);
    expect(await runs.checkChangeForAgent(ada, changeId)).toMatchObject({ expired: true });
  });

  it('a test that stopped before the submit passes, with no values to expect', async () => {
    memory.records.set(write.contract.skill_id, write);
    const dryRun: Partial<RunView> = {
      status: 'succeeded',
      finished: true,
      result: {
        outcome: 'dry_run',
        output: null,
        evidence: {
          source_url: 'https://supplier.example/updates',
          observed_at: '2026-12-22T14:00:00Z',
          checks: [],
        },
        change: { submitted: false, request: 'POST /updates', status: null },
      },
    };
    const { runs, started } = setup(dryRun);
    const report = (await runs.test(ada, {
      skillId: write.contract.skill_id,
      expectedRevision: write.revision,
      inputs: { order_id: 'PO-3003', message: 'Any news?' },
      expected: {},
    })) as SkillRunReport;
    expect(started[0]).toMatchObject({ purpose: 'test' });
    expect(started[0]?.approval_id).toBeUndefined();
    expect((await runs.check(ada, { runId: report.runId })).test?.verdict).toBe('passed');
  });

  it('a test the runtime wants approved becomes a change request', async () => {
    memory.records.set(write.contract.skill_id, write);
    const refusing = {
      start: async () => ({
        ok: false as const,
        request_id: 'r',
        error: { code: 'APPROVAL_REQUIRED' as const, message: 'Approve first.' },
      }),
      status: async () => {
        throw new Error('not started');
      },
    };
    const practice = createRuns({
      store: memory.store,
      registry: createRegistry(memory.store),
      runner: refusing,
      workItems: { addComment },
    });
    const asked = await practice.test(ada, {
      skillId: write.contract.skill_id,
      expectedRevision: write.revision,
      inputs: { order_id: 'PO-3003', message: 'Any news?' },
      expected: {},
    });
    expect(asked).toMatchObject({ approvalRequired: true, purpose: 'test' });
  });

  it('a schedule can never run it, and scheduled lookups say they are scheduled', async () => {
    const { runs, started } = setup(verified({ reference: 'UPD-1' }));
    await expect(
      runs.startScheduled(
        ada,
        write.contract.skill_id,
        { order_id: 'PO-3003', message: 'x' },
        'k-1',
      ),
    ).rejects.toEqual(code('ACCESS_DENIED'));
    expect(started).toHaveLength(0);
    publishSkill();
    await runs.startScheduled(ada, skillId(), { order_id: 'A-1' }, 'k-2');
    expect(started[0]).toMatchObject({ trigger: 'schedule', idempotency_key: 'k-2' });
  });
});
