import { Alert02Icon } from '@hugeicons/core-free-icons';
import { Icon } from '@taughtly/shared-ui';
import type { ReactNode } from 'react';

/** The solid block with a warning sign sets a problem apart from every other box. */
export function Problem({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div
      role="alert"
      className="flex overflow-hidden rounded-control border border-problem bg-surface"
    >
      <span className="flex w-10 shrink-0 justify-center bg-problem pt-2.5 text-on-problem">
        <Icon icon={Alert02Icon} size={20} />
      </span>
      <div className="min-w-0 grow px-3 py-2.5">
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

/** The bar at the bottom that holds the next action. */
export function Footer({ children }: { children: ReactNode }) {
  return <footer className="shrink-0 border-t border-line bg-surface p-4">{children}</footer>;
}
