import { cn } from './cn.js';

const DOTS = {
  /** Something that happened. */
  step: 'size-2 rounded-full bg-line-strong',
  /** The answer, or the start of a section. */
  main: 'size-3 rounded-full bg-accent',
  /** The dot of the mark, where a page ends. */
  end: 'size-4 rounded-full bg-accent',
  /** The tip while recording. */
  live: 'size-3 record-dot text-record',
  /** The tip while paused or stopped. Square, so it does not rest on colour. */
  stopped: 'size-2.5 rounded-[2px] bg-ink-soft',
};

/** A point on a `trail`. Set its height with a top class. */
export function TrailDot({ kind, className }: { kind: keyof typeof DOTS; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'absolute left-(--trail-x) -translate-x-1/2 -translate-y-1/2',
        DOTS[kind],
        className,
      )}
    />
  );
}

/** Work under way: the dot runs along its trail. The words beside it say what is happening. */
export function Busy() {
  return (
    <span aria-hidden="true" className="relative h-2 w-6.5 shrink-0">
      <span className="absolute inset-x-0 top-1/2 h-0.5 -translate-y-1/2 bg-current opacity-35" />
      <span className="trail-run absolute left-0 size-2 rounded-full bg-current" />
    </span>
  );
}
