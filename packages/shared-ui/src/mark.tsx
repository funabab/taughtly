/** The Taughtly mark: a T whose stem is the record dot's trail. */
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 96 96" aria-hidden="true" className={className}>
      <rect width="96" height="96" rx="27" fill="#0a7055" />
      <rect x="21" y="23" width="54" height="15" rx="7.5" fill="#fff" />
      <path d="M40.5 38h15v17h-15z" fill="#fff" />
      <circle cx="48" cy="66" r="11" fill="#fff" />
    </svg>
  );
}
