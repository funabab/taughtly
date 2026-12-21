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
}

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
  const acquired = await coordinator.acquire(ref, options.owner, options.leaseMs);
  if (acquired.kind === 'busy') return { kind: 'retry', afterMs: 15_000 };
  if (acquired.kind !== 'acquired') return { kind: 'done' };

  const { lease, run } = acquired;
  const outcome = await execute(run, AbortSignal.timeout(options.timeoutMs));
  if (outcome.kind === 'retry') {
    await coordinator.release(lease, { refundAttempt: outcome.refundAttempt ?? false });
    return { kind: 'retry', afterMs: outcome.afterMs };
  }
  await coordinator.finish(lease, {
    status: outcome.status,
    ...(outcome.errorCode ? { errorCode: outcome.errorCode } : {}),
    ...(outcome.output === undefined ? {} : { output: outcome.output }),
  });
  return { kind: 'done' };
}
