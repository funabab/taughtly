/** The Taughtly mark: a T whose stem is the record dot's trail. */
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 96 96" aria-hidden="true" className={className}>
      <rect width="96" height="96" rx="21" fill="var(--tl-accent)" />
      <g fill="var(--tl-on-accent)">
        <rect x="21" y="23" width="54" height="15" rx="3" />
        <rect x="40.5" y="38" width="15" height="17" />
        <circle cx="48" cy="67" r="10.5" />
      </g>
    </svg>
  );
}
