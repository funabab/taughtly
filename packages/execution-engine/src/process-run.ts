import type { RunCoordinatorPort, RunRecord, RunRef, TerminalStatus } from '@taughtly/contracts';

export type RunOutcome =
  | { kind: 'finished'; status: TerminalStatus; errorCode?: string; output?: unknown }
  /** Nothing happened outside and it is safe to try again. */
  | { kind: 'retry'; afterMs: number; refundAttempt?: boolean };

export type RunExecutor = (run: RunRecord, signal: AbortSignal) => Promise<RunOutcome>;

export interface ProcessOptions {
  owner: string;
  leaseMs: number;
  /** Must be shorter than the lease, so a run stops before another worker can take it. */
  timeoutMs: number;
  /** Shortest time between two runs starting. Runs that wait come back in the order they arrived. */
  startIntervalMs: number;
}

/** A waiting run asks again at least this often, in case the runs before it end early. */
const MAX_QUEUE_WAIT_MS = 60_000;

/** `done`: acknowledge the message. `retry`: deliver it again later. */
export type ProcessResult = { kind: 'done' } | { kind: 'retry'; afterMs: number };

/**
 * Handles one delivery of a run. Safe for duplicate and late deliveries: only the lease holder
 * executes, and a finished run is never executed again.
 */
export async function processRun(
  coordinator: RunCoordinatorPort,
  ref: RunRef,
  execute: RunExecutor,
  options: ProcessOptions,
): Promise<ProcessResult> {
  // Each waiting run gets its own time, instead of all of them asking for the same free browser.
  const waitForTurn = async (leastMs: number): Promise<ProcessResult> => {
    const turnMs = (await coordinator.runsAhead(ref)) * options.startIntervalMs;
    return { kind: 'retry', afterMs: Math.max(leastMs, Math.min(turnMs, MAX_QUEUE_WAIT_MS)) };
  };
  const acquired = await coordinator.acquire(ref, options.owner, options.leaseMs);
  if (acquired.kind === 'busy') return waitForTurn(15_000);
  if (acquired.kind !== 'acquired') return { kind: 'done' };

  const { lease, run } = acquired;
  const outcome = await execute(run, AbortSignal.timeout(options.timeoutMs));
  if (outcome.kind === 'retry') {
    await coordinator.release(lease, { refundAttempt: outcome.refundAttempt ?? false });
    return outcome.refundAttempt
      ? waitForTurn(outcome.afterMs)
      : { kind: 'retry', afterMs: outcome.afterMs };
  }
  await coordinator.finish(lease, {
    status: outcome.status,
    ...(outcome.errorCode ? { errorCode: outcome.errorCode } : {}),
    ...(outcome.output === undefined ? {} : { output: outcome.output }),
  });
  return { kind: 'done' };
}
