import {
  ArrowLeft02Icon,
  ArrowRight02Icon,
  PuzzleIcon,
  Refresh01Icon,
  SquareLock02Icon,
} from '@hugeicons/core-free-icons';
import { cn, Icon, Mark } from '@taughtly/shared-ui';
import { type ReactNode, useEffect, useRef, useState } from 'react';

/** The practice site in the pictures, under a made-up address. */
export const SITE = 'northwind-supply.example';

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
        <Trace from={from} to={to} />
      </div>
    </div>
  );
}

const BEND = 24;

/** The bright line and the dot that follow the scrolling along a `Turn`. */
function Trace({ from, to }: { from: string; to: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [path, setPath] = useState('');
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    const measure = () => {
      const { offsetHeight: height, offsetWidth: width } = box;
      if (!height) return;
      if (width < 960) return setPath(`M35 0V${height}`);
      const [start = 0, end = 0] = [...box.querySelectorAll('i')].map((mark) => mark.offsetLeft);
      const middle = height / 2;
      const side = Math.sign(end - start) * BEND;
      setPath(
        `M${start} 0V${middle - BEND}Q${start} ${middle} ${start + side} ${middle}` +
          `H${end - side}Q${end} ${middle} ${end} ${middle + BEND}V${height}`,
      );
    };
    const sizes = new ResizeObserver(measure);
    sizes.observe(box);
    return () => sizes.disconnect();
  }, []);
  return (
    <div ref={ref} className="tracing absolute inset-0">
      <i className="absolute top-0" style={{ left: `calc(${from})` }} />
      <i className="absolute top-0" style={{ left: `calc(${to})` }} />
      {path && (
        <>
          <svg
            aria-hidden="true"
            className="absolute size-full overflow-visible text-ink"
            fill="none"
          >
            <path
              d={path}
              pathLength="1"
              stroke="currentColor"
              strokeWidth="2"
              className="trace-line"
            />
          </svg>
          <span
            className="trace-dot absolute top-0 left-0 size-3 rounded-full bg-accent"
            style={{ offsetPath: `path("${path}")` }}
          />
        </>
      )}
    </div>
  );
}

/** The same, down the straight trail of a section. */
export function TraceDown() {
  return (
    <div
      aria-hidden="true"
      className="tracing pointer-events-none absolute inset-y-0 left-(--trail-x) w-0"
    >
      <div className="absolute inset-y-0 -left-px w-0.5 overflow-hidden">
        <div className="trace-down h-full bg-ink" />
      </div>
      <div className="trace-tip h-full">
        <span className="absolute bottom-0 left-0 size-3 -translate-x-1/2 translate-y-1/2 rounded-full bg-accent" />
      </div>
    </div>
  );
}

/** The top of a browser window, with one tab. */
export function BrowserBar({ title, path }: { title: string; path: string }) {
  return (
    <div className="bg-sunken text-xs text-ink-soft">
      <div className="flex h-9.5 items-end gap-4 pr-3 pl-4">
        <span aria-hidden="true" className="flex gap-1.5 self-center">
          <i className="size-2.5 rounded-full bg-line-strong/45" />
          <i className="size-2.5 rounded-full bg-line-strong/45" />
          <i className="size-2.5 rounded-full bg-line-strong/45" />
        </span>
        <span className="flex h-7.5 min-w-0 items-center gap-2 rounded-t-lg bg-surface pr-6 pl-3 text-ink-mid">
          <span aria-hidden="true" className="size-3 shrink-0 rounded-[3px] bg-ink-soft" />
          <span className="truncate">{title}</span>
        </span>
      </div>
      <div className="flex h-10.5 items-center gap-2.5 bg-surface px-3.5">
        <Icon icon={ArrowLeft02Icon} size={16} className="max-sm:hidden" />
        <Icon icon={ArrowRight02Icon} size={16} className="opacity-40 max-sm:hidden" />
        <Icon icon={Refresh01Icon} size={14} className="max-sm:hidden" />
        <span className="hollow flex h-7 min-w-0 grow items-center gap-2 rounded-full px-3">
          <Icon icon={SquareLock02Icon} size={12} />
          <span className="truncate">
            <span className="text-ink">{SITE}</span>
            {path}
          </span>
        </span>
        <Icon icon={PuzzleIcon} size={16} className="max-sm:hidden" />
        <Mark className="size-5 shrink-0" />
      </div>
    </div>
  );
}

/** The practice site's own header. */
export function SiteBar({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'flex h-11 items-center gap-5 bg-ink-mid px-5 text-sm text-on-ink sm:px-8 dark:bg-wash dark:text-ink',
        className,
      )}
    >
      <span className="font-semibold">Northwind Supply</span>
      <span>Orders</span>
      <span className="opacity-65">Reports</span>
    </div>
  );
}

/** The heading of a section. */
export function Title({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h2 id={id} className="title lit text-[2.25rem] sm:text-5xl lg:text-[3.75rem]">
      {children}
    </h2>
  );
}
