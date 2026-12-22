import { D1SqlDatabase } from '@taughtly/adapters/cloudflare';
import { SqlApprovalStore, SqlProofStore, SqlRunCoordinator } from '@taughtly/adapters/sql';
import type { OutboxMessage, RunCoordinatorPort, RunRecord, RunRef } from '@taughtly/contracts';
import { processRun, purgeRuns, type RunOutcome } from '@taughtly/execution-engine';
import type { RunPayload } from './api.js';
import { MAX_SESSION_MS } from './browser-session.js';

const TIMEOUT_MS = MAX_SESSION_MS + 15_000;
const LEASE_MS = TIMEOUT_MS + 30_000;
/** Workers Free opens one new browser every 20 seconds. */
const START_INTERVAL_MS = 20_000;

export async function flushOutbox(env: Env, coordinator: RunCoordinatorPort): Promise<void> {
  const messages = await coordinator.pendingOutbox(20);
  if (!messages.length) return;
  // Send first, mark second: a crash in between causes a duplicate, never a loss.
  await env.RUN_QUEUE.sendBatch(messages.map((body) => ({ body })));
  await coordinator.markSent(messages.map((message) => message.id));
}

export async function consumeRuns(batch: MessageBatch<OutboxMessage>, env: Env): Promise<void> {
  const coordinator = new SqlRunCoordinator(new D1SqlDatabase(env.DB));
  for (const message of batch.messages) {
    // Callers read the result through GET /v1/runs/{id}; nothing is pushed to them yet.
    if (message.body.topic !== 'run.dispatch') {
      message.ack();
      continue;
    }
    const result = await processRun(
      coordinator,
      message.body,
      (run, signal) => execute(env, run, signal),
      {
        owner: message.id,
        leaseMs: LEASE_MS,
        timeoutMs: TIMEOUT_MS,
        startIntervalMs: START_INTERVAL_MS,
      },
    );
    if (result.kind === 'done') message.ack();
    else message.retry({ delaySeconds: Math.ceil(result.afterMs / 1000) });
  }
}

/** Every minute: resend lost messages, requeue crashed runs and expire old waits. */
export async function recoverRuns(env: Env): Promise<void> {
  const coordinator = new SqlRunCoordinator(new D1SqlDatabase(env.DB));
  await coordinator.recover({ stallMs: 5 * 60_000 });
  await flushOutbox(env, coordinator);
}

/** Every hour: delete runs that finished 30 days ago. */
export async function purgeFinishedRuns(env: Env): Promise<void> {
  // Approvals nobody used. Used ones are deleted with their run.
  await new SqlApprovalStore(new D1SqlDatabase(env.DB)).purgeUnused();
  const deleted = await purgeRuns(new SqlRunCoordinator(new D1SqlDatabase(env.DB)), (ref) =>
    sessionOf(env, ref).forget(),
  );
  console.log(JSON.stringify({ event: 'runs_purged', deleted }));
}

const sessionOf = (env: Env, { tenantId, runId }: RunRef) =>
  env.BROWSER_SESSION.getByName(`${tenantId}:${runId}`);

const stop = (code: 'UNKNOWN_OUTCOME' | 'APPROVAL_INVALID', message: string): RunOutcome => ({
  kind: 'finished',
  status: code === 'UNKNOWN_OUTCOME' ? 'needs_review' : 'failed',
  errorCode: code,
  output: { code, message },
});

async function execute(env: Env, run: RunRecord, signal: AbortSignal): Promise<RunOutcome> {
  const { skill, inputs, submit = 'read', approvalId } = run.payload as RunPayload;
  const ref = { tenantId: run.tenantId, runId: run.runId };
  if (submit === 'submit') {
    // An earlier attempt of a change may have sent it, so it is never tried again by itself.
    if (run.attempt > 1) {
      return stop(
        'UNKNOWN_OUTCOME',
        'An earlier attempt stopped part way, so the change may or may not have been sent. Check the website before asking again.',
      );
    }
    // The approval was bound to this run when it was accepted. Check that it still is.
    const approval = approvalId
      ? await new SqlApprovalStore(new D1SqlDatabase(env.DB)).get(run.tenantId, approvalId)
      : null;
    if (approval?.runId !== run.runId) {
      return stop('APPROVAL_INVALID', 'This run has no approval of its own. Nothing was sent.');
    }
  }
  const session = sessionOf(env, ref);
  let outcome: Awaited<ReturnType<typeof session.runSkill>>;
  try {
    const stopped = new Promise<never>((_, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    });
    outcome = await Promise.race([session.runSkill(ref, skill, inputs, submit), stopped]);
  } catch (error) {
    // The session object crashed or stopped answering.
    console.error(JSON.stringify({ event: 'session_crashed', text: String(error).slice(0, 300) }));
    if (submit === 'submit') {
      return stop(
        'UNKNOWN_OUTCOME',
        'The browser stopped during the change, so it may or may not have been sent. Check the website before asking again.',
      );
    }
    // Reads and dry runs change nothing, so running again is safe.
    return { kind: 'retry', afterMs: 5_000 };
  }
  if (outcome.kind !== 'later') {
    // Saved before the run finishes, so a finished run already has its pictures. Never worth the result.
    const pictures = [
      ['after', outcome.proof],
      ['before', outcome.proofBefore],
    ] as const;
    for (const [kind, image] of pictures) {
      if (!image) continue;
      await new SqlProofStore(new D1SqlDatabase(env.DB), kind)
        .save(ref, { contentType: 'image/jpeg', image })
        .catch((error) =>
          console.error(
            JSON.stringify({ event: 'proof_not_saved', kind, text: String(error).slice(0, 300) }),
          ),
        );
    }
  }
  if (outcome.kind === 'verified') {
    return { kind: 'finished', status: 'succeeded', output: outcome.result };
  }
  if (outcome.kind === 'later') {
    return { kind: 'retry', afterMs: outcome.afterMs, refundAttempt: true };
  }
  const { code, message } = outcome;
  return {
    kind: 'finished',
    status:
      code === 'TIMEOUT' ? 'timed_out' : code === 'UNKNOWN_OUTCOME' ? 'needs_review' : 'failed',
    errorCode: code,
    output: { code, message },
  };
}
