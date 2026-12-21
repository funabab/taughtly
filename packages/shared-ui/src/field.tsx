import { Alert02Icon } from '@hugeicons/core-free-icons';
import type { ReactNode } from 'react';
import { Icon } from './icon.js';

export const inputClass =
  'mt-1.5 block w-full rounded-control border border-line-strong bg-surface px-3 py-2 text-ink placeholder:text-ink-soft focus-visible:-outline-offset-1';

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
        <span role="alert" className="mt-1.5 flex gap-1.5 font-semibold text-problem">
          <Icon icon={Alert02Icon} size={16} className="mt-0.5" />
          {error}
        </span>
      )}
    </label>
  );
}
