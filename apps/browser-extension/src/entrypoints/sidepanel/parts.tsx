import { cn } from '@taughtly/shared-ui';
import type { ComponentProps, ReactNode } from 'react';

type Tone = 'ink' | 'signal' | 'plain' | 'quiet';

const TONES: Record<Tone, string> = {
  ink: 'bg-ink text-on-ink hover:bg-ink/90',
  signal: 'bg-signal text-white hover:bg-signal/90',
  plain: 'border border-line-strong bg-paper text-ink hover:bg-wash',
  quiet: 'text-ink-soft hover:bg-wash hover:text-ink',
};

export function Button({
  tone = 'plain',
  className,
  ...props
}: ComponentProps<'button'> & { tone?: Tone }) {
  return (
    <button
      type="button"
      className={cn(
        'pressable inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-4 font-semibold disabled:opacity-55',
        TONES[tone],
        className,
      )}
      {...props}
    />
  );
}

export function IconButton({ label, ...props }: ComponentProps<'button'> & { label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className="pressable inline-flex size-8 shrink-0 items-center justify-center rounded-md text-ink-soft hover:bg-wash hover:text-ink"
      {...props}
    />
  );
}

export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string | null;
  children: ReactNode;
}) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the field is passed in as children
    <label className="block">
      <span className="font-semibold">{label}</span>
      {hint && <span className="ml-1.5 text-ink-soft">{hint}</span>}
      {children}
      {error && (
        <span role="alert" className="mt-1.5 block font-semibold text-signal-text">
          {error}
        </span>
      )}
    </label>
  );
}

export const inputClass =
  'mt-1.5 block w-full rounded-lg border border-line-strong bg-paper px-3 py-2 text-ink placeholder:text-ink-soft/80';

export function Problem({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="border-l-4 border-signal bg-wash px-3 py-2.5">
      {children}
    </p>
  );
}

/** The Taughtly mark: a T whose stem is the record dot's trail. */
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 96 96" aria-hidden="true" className={className}>
      <rect width="96" height="96" rx="21" fill="#d13c08" />
      <rect x="21" y="23" width="54" height="15" rx="3" fill="#fff" />
      <rect x="40.5" y="38" width="15" height="17" fill="#fff" />
      <circle cx="48" cy="67" r="10.5" fill="#fff" />
    </svg>
  );
}
