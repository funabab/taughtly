import type { ReactNode } from 'react';
import { cn } from './cn.js';

/**
 * An illustration, made only of the parts below. Decoration to a screen reader, so the words
 * beside it must say the same. docs/style-guide.md has the rules.
 *
 * It is drawn at its real size and may shrink to fit, but never grows, so lines stay 2 px.
 */
export function Drawing({
  width,
  height,
  className,
  children,
}: {
  width: number;
  height: number;
  className?: string;
  children: ReactNode;
}) {
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      aria-hidden="true"
      className={cn('h-auto max-w-full overflow-visible', className)}
      fill="none"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Something on a screen. `blank` is a place still to be filled in, or something that can't happen. */
export function Frame({ blank, radius = 6, ...box }: Box & { blank?: boolean; radius?: number }) {
  return (
    <rect
      {...box}
      rx={radius}
      strokeDasharray={blank ? '3 5' : undefined}
      className={cn('stroke-line-strong', !blank && 'fill-surface')}
    />
  );
}

/** The outline of anything that isn't a rectangle. */
export function Outline({ d }: { d: string }) {
  return <path d={d} className="fill-surface stroke-line-strong" />;
}

/** The way things go. */
export function Path({ d }: { d: string }) {
  return <path d={d} className="stroke-ink" />;
}

/** `main` is where to look, once in a drawing. `step` is a stop on the way. */
export function Dot({ x, y, kind = 'step' }: { x: number; y: number; kind?: 'step' | 'main' }) {
  return <circle cx={x} cy={y} r={kind === 'main' ? 7 : 4} className="fill-accent" />;
}

/** Where the way ends without going on. */
export function Stop({ x, y }: { x: number; y: number }) {
  return <rect x={x - 5} y={y - 5} width="10" height="10" rx="2" className="fill-ink" />;
}

/** Text too small to read, or a solid part of the product. */
export function Bar({ solid, ...box }: Box & { solid?: boolean }) {
  return (
    <rect
      {...box}
      rx={Math.min(4, box.height / 2)}
      className={solid ? 'fill-accent' : 'fill-trail'}
    />
  );
}

/** Words a person will see on their own screen, or a name for a step. */
export function Words({
  x,
  y,
  mono,
  middle,
  children,
}: {
  x: number;
  y: number;
  mono?: boolean;
  middle?: boolean;
  children: string;
}) {
  return (
    <text
      x={x}
      y={y}
      textAnchor={middle ? 'middle' : undefined}
      className={cn('fill-ink', mono ? 'font-mono text-[0.8125rem]' : 'text-sm')}
    >
      {children}
    </text>
  );
}
