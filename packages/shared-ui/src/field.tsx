import type { ReactNode } from 'react';

export const inputClass =
  'mt-1.5 block w-full rounded-field border border-line-strong bg-surface px-3.5 py-2.5 text-ink placeholder:text-ink-soft focus-visible:-outline-offset-1';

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
      <span className="font-medium">{label}</span>
      {hint && <span className="ml-1.5 text-ink-soft">{hint}</span>}
      {children}
      {error && (
        <span role="alert" className="mt-1.5 block font-medium text-danger-text">
          {error}
        </span>
      )}
    </label>
  );
}
