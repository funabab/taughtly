import type { RunCoordinatorPort, RunRef } from '@taughtly/contracts';

/** The limit for execution evidence in docs/security.md, and the same as the Forge app's records. */
export const RUN_RETENTION_MS = 30 * 24 * 60 * 60_000;
/** Runs deleted in one pass. The rest wait for the next pass. */
const PASS_SIZE = 100;

/**
 * Deletes runs that finished longer ago than the retention limit. `forgetSession` clears what the
 * browser session kept. The run is deleted only after that, so a failure is tried again next time.
 */
export async function purgeRuns(
  coordinator: Pick<RunCoordinatorPort, 'finishedBefore' | 'deleteFinished'>,
  forgetSession: (ref: RunRef) => Promise<void>,
): Promise<number> {
  const old = await coordinator.finishedBefore(RUN_RETENTION_MS, PASS_SIZE);
  const cleared = await Promise.allSettled(old.map(forgetSession));
  const deleted = await coordinator.deleteFinished(
    old.filter((_, index) => cleared[index]?.status === 'fulfilled'),
  );
  const failure = cleared.find((result) => result.status === 'rejected');
  if (failure) throw new Error('Some old runs were not deleted.', { cause: failure.reason });
  return deleted;
}
