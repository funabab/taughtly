/**
 * Durable run coordination. One coordinator owns run state, leases, effect records and resource
 * locks, so every method below is a single atomic operation in the store. See docs/adr/0006.
 */

export const TERMINAL_STATUSES = [
  'succeeded',
  'partially_succeeded',
  'needs_review',
  'failed',
  'timed_out',
  'canceled',
] as const;
export const WAITING_STATUSES = [
  'waiting_input',
  'waiting_auth',
  'waiting_approval',
  'waiting_human',
] as const;

export type TerminalStatus = (typeof TERMINAL_STATUSES)[number];
export type WaitingStatus = (typeof WAITING_STATUSES)[number];
export type RunStatus = 'queued' | 'running' | WaitingStatus | TerminalStatus;

export interface RunRef {
  tenantId: string;
  runId: string;
}

export interface AcceptRunRequest {
  tenantId: string;
  principalId: string;
  skillId: string;
  skillVersion: string;
  operation: string;
  idempotencyKey: string;
  requestHash: string;
  contractHash: string;
  /** What to execute. Opaque to the coordinator. */
  payload: unknown;
  /** Whole-run deadline, including waits. */
  deadlineMs: number;
}

export interface RunRecord extends RunRef {
  status: RunStatus;
  fence: number;
  attempt: number;
  checkpoint: number;
  skillId: string;
  skillVersion: string;
  contractHash: string;
  requestHash: string;
  payload: unknown;
  deadlineAt: number;
  createdAt: number;
  updatedAt: number;
  errorCode: string | null;
  output: unknown;
  cancelRequested: boolean;
}

export type AcceptResult =
  | { kind: 'created' | 'existing'; run: RunRecord }
  | { kind: 'conflict'; runId: string }
  | { kind: 'quota' };

/** Proof of ownership. Any state change made with a superseded fence is refused. */
export interface Lease extends RunRef {
  owner: string;
  fence: number;
}

export type AcquireResult =
  | { kind: 'acquired'; lease: Lease; run: RunRecord }
  | { kind: 'busy' | 'not_runnable' | 'exhausted' };

export type EffectStatus = 'claimed' | 'confirmed' | 'absent' | 'unknown';

export interface EffectRecord {
  effectKey: string;
  status: EffectStatus;
  externalId: string | null;
  /** False while the previous attempt's request could still be in flight. */
  settled: boolean;
}

export type ClaimResult =
  | { kind: 'claimed'; resourceFence: number }
  /** An earlier attempt already claimed this effect. Never apply it again without reconciling. */
  | { kind: 'existing'; effect: EffectRecord }
  | { kind: 'resource_locked' | 'canceled' | 'lease_lost' };

export interface WaitRequest {
  status: WaitingStatus;
  /** Hash of a one-use token. The token itself is never stored. */
  tokenHash: string;
  /** What the person is deciding, for example the effect hash of an approval. */
  subject: string;
  ttlMs: number;
}

export interface OutboxMessage extends RunRef {
  id: string;
  topic: 'run.dispatch' | 'run.finished';
}

export interface RunCoordinatorPort {
  accept(request: AcceptRunRequest): Promise<AcceptResult>;
  get(ref: RunRef): Promise<RunRecord | null>;
  acquire(ref: RunRef, owner: string, ttlMs: number): Promise<AcquireResult>;
  renew(lease: Lease, ttlMs: number): Promise<boolean>;
  claimEffect(
    lease: Lease,
    effect: { effectKey: string; effectHash: string; resourceKey: string; settleMs: number },
  ): Promise<ClaimResult>;
  settleEffect(
    lease: Lease,
    effectKey: string,
    outcome: { status: 'confirmed' | 'absent' | 'unknown'; externalId?: string },
  ): Promise<boolean>;
  checkpoint(lease: Lease, nextStep: number): Promise<boolean>;
  /** Consumes a granted decision exactly once for this subject. */
  takeDecision(lease: Lease, subject: string): Promise<'granted' | 'denied' | 'none'>;
  wait(lease: Lease, request: WaitRequest): Promise<boolean>;
  resume(
    ref: RunRef,
    decision: { tokenHash: string; subject: string; granted: boolean },
  ): Promise<boolean>;
  finish(
    lease: Lease,
    result: { status: TerminalStatus; errorCode?: string; output?: unknown },
  ): Promise<boolean>;
  /** Gives the lease back so another delivery can continue immediately. */
  release(lease: Lease, options?: { refundAttempt?: boolean }): Promise<boolean>;
  requestCancel(ref: RunRef): Promise<'canceled' | 'requested' | 'ignored'>;
  /** Requeues crashed or lost runs and expires waits. Safe to run concurrently. */
  recover(options: { stallMs: number }): Promise<{ requeued: number; expired: number }>;
  /** Unfinished runs, of any tenant, that are ready to execute and were created before this one. */
  runsAhead(ref: RunRef): Promise<number>;
  /** Finished runs whose last change is older than this, oldest first. */
  finishedBefore(ageMs: number, limit: number): Promise<RunRef[]>;
  /** Removes finished runs with everything stored about them. Ignores unfinished ones. */
  deleteFinished(refs: RunRef[]): Promise<number>;
  pendingOutbox(limit: number): Promise<OutboxMessage[]>;
  markSent(ids: string[]): Promise<void>;
}

export interface QueuePort {
  send(message: OutboxMessage): Promise<void>;
}
