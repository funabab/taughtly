import type { ComponentProps } from 'react';
import { cn } from './cn.js';

export function Card({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('rounded-card border border-line bg-surface', className)} {...props} />;
}

/** A short status or count. The only round shape with words in it: actions are rectangles. */
export function Badge({ className, ...props }: ComponentProps<'span'>) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-0.5 font-mono text-xs font-medium whitespace-nowrap text-ink-soft',
        className,
      )}
      {...props}
    />
  );
}
