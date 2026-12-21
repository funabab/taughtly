import { Alert02Icon } from '@hugeicons/core-free-icons';
import { Icon } from '@taughtly/shared-ui';
import type { ReactNode } from 'react';

export function Problem({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div role="alert" className="flex gap-2.5 rounded-field bg-danger-wash px-3.5 py-3">
      <Icon icon={Alert02Icon} className="mt-0.5 text-danger-text" />
      <div className="min-w-0">
        <p className="wrap-anywhere">{children}</p>
        {action && <div className="mt-2.5">{action}</div>}
      </div>
    </div>
  );
}

/** A large heading with the text that belongs to it. */
export function Heading({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <div>
      <h2 className="title text-[1.625rem]">{title}</h2>
      {children && <div className="mt-2.5 space-y-2.5 text-ink-soft">{children}</div>}
    </div>
  );
}

/** The raised sheet at the bottom that holds the next action. */
export function Footer({ children }: { children: ReactNode }) {
  return (
    <footer className="relative shrink-0 rounded-t-sheet border-t border-line bg-surface p-4 shadow-sheet">
      {children}
    </footer>
  );
}
