import { D1SqlDatabase } from '@taughtly/adapters/cloudflare';
import { SqlProofStore, SqlRunCoordinator } from '@taughtly/adapters/sql';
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
  const deleted = await purgeRuns(new SqlRunCoordinator(new D1SqlDatabase(env.DB)), (ref) =>
    sessionOf(env, ref).forget(),
  );
  console.log(JSON.stringify({ event: 'runs_purged', deleted }));
}

const sessionOf = (env: Env, { tenantId, runId }: RunRef) =>
  env.BROWSER_SESSION.getByName(`${tenantId}:${runId}`);

async function execute(env: Env, run: RunRecord, signal: AbortSignal): Promise<RunOutcome> {
  const { skill, inputs } = run.payload as RunPayload;
  const ref = { tenantId: run.tenantId, runId: run.runId };
  const session = sessionOf(env, ref);
  let outcome: Awaited<ReturnType<typeof session.runSkill>>;
  try {
    const stopped = new Promise<never>((_, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    });
    outcome = await Promise.race([session.runSkill(ref, skill, inputs), stopped]);
  } catch (error) {
    // The session object crashed or stopped answering. Skills are read-only today, so running again is safe.
    console.error(JSON.stringify({ event: 'session_crashed', text: String(error).slice(0, 300) }));
    return { kind: 'retry', afterMs: 5_000 };
  }
  if (outcome.kind !== 'later' && outcome.proof) {
    // Saved before the run finishes, so a finished run already has its picture. Never worth the result.
    await new SqlProofStore(new D1SqlDatabase(env.DB))
      .save(ref, { contentType: 'image/jpeg', image: outcome.proof })
      .catch((error) =>
        console.error(
          JSON.stringify({ event: 'proof_not_saved', text: String(error).slice(0, 300) }),
        ),
      );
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
    status: code === 'TIMEOUT' ? 'timed_out' : 'failed',
    errorCode: code,
    output: { code, message },
  };
}
