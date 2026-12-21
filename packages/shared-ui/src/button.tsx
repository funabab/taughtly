import type { ComponentProps } from 'react';
import { cn } from './cn.js';

const TONES = {
  /** The one next step on a screen. */
  accent: 'bg-accent text-on-accent hover:bg-accent/85',
  plain: 'border border-line bg-surface text-ink hover:bg-wash',
  quiet: 'text-ink-soft hover:bg-wash hover:text-ink',
  /** Deletes something. Its words and icon say so, because red is not in the palette yet. */
  danger: 'border border-problem bg-surface text-problem hover:bg-wash',
};

export type ButtonTone = keyof typeof TONES;

export function Button({
  tone = 'plain',
  size = 'md',
  className,
  ...props
}: ComponentProps<'button'> & { tone?: ButtonTone; size?: 'md' | 'lg' }) {
  return (
    <button
      type="button"
      className={cn(
        'pressable inline-flex items-center justify-center gap-2 rounded-control font-semibold disabled:opacity-50',
        size === 'lg' ? 'min-h-12 px-5 text-base' : 'min-h-10 px-4',
        TONES[tone],
        className,
      )}
      {...props}
    />
  );
}

export function IconButton({
  label,
  className,
  ...props
}: ComponentProps<'button'> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        'pressable inline-flex size-8 shrink-0 items-center justify-center rounded-control text-ink-soft hover:bg-wash hover:text-ink',
        className,
      )}
      {...props}
    />
  );
}
