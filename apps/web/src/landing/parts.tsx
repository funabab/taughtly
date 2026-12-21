import { cn, TrailDot } from '@taughtly/shared-ui';
import type { ReactNode } from 'react';

/** The practice site in the pictures, under a made-up address. */
export const SITE = 'northwind-supply.example';

/** A step as the recorder shows it. */
export function Step({
  number,
  verb,
  object,
  detail,
  value,
  result,
  strand,
  className,
}: {
  number: number;
  verb: string;
  object: string;
  detail?: string;
  value?: ReactNode;
  result?: boolean;
  /** The strands end at this step. */
  strand?: boolean;
  className?: string;
}) {
  return (
    <li className={cn('trail pr-3 pl-(--step-room)', result ? 'py-1.5' : 'py-2', className)}>
      <span
        className={cn(
          'absolute left-0 w-[calc(var(--trail-x)-0.6rem)] text-right font-mono text-[0.6875rem] leading-5.5 text-ink-soft tabular-nums',
          result ? 'top-4' : 'top-2',
        )}
      >
        {number}
      </span>
      {result && (
        <span
          aria-hidden="true"
          className="absolute top-6.5 left-(--trail-x) h-0.5 w-[calc(var(--step-room)-var(--trail-x))] bg-accent"
        />
      )}
      {strand && <i data-strand="" className="absolute top-[1.6875rem] left-(--trail-x) size-px" />}
      <TrailDot
        kind={result ? 'main' : 'step'}
        className={result ? 'top-[1.6875rem]' : 'top-4.75'}
      />
      <div className={cn(result && 'rounded-control border-2 border-accent bg-surface px-3 py-2')}>
        <p>
          {verb} <span className="font-semibold">{object}</span>
          {detail && <span className="text-ink-soft"> {detail}</span>}
        </p>
        {value && (
          <p className={cn('mt-0.5', result && 'text-lg font-bold tracking-[-0.01em]')}>{value}</p>
        )}
      </div>
    </li>
  );
}

/**
 * The trail between two sections: down, across and down again. `from` and `to` are distances from
 * the left edge. On small screens every trail is on the left, so it only runs down.
 */
export function Turn({
  from,
  to,
  right,
  className,
}: {
  from: string;
  to: string;
  /** Set when it turns to the right. */
  right?: boolean;
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      style={{ '--from': from, '--to': to } as React.CSSProperties}
      className={cn('wrap', className)}
    >
      <div className={cn('turn', right && 'turn-right')}>
        <span />
        <span />
      </div>
    </div>
  );
}

/** The heading of a section. */
export function Title({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h2 id={id} className="title text-[2.25rem] sm:text-5xl lg:text-[3.5rem]">
      {children}
    </h2>
  );
}
