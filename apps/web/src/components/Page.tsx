import { Link } from '@tanstack/react-router';
import { cn, Mark, TrailDot } from '@taughtly/shared-ui';
import type { ReactNode } from 'react';
import { EFFECTIVE_DATE, IS_DRAFT, SUPPORT_EMAIL } from '../site';

export function Page({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#content" className="skip-link">
        Skip to content
      </a>
      {IS_DRAFT && (
        <p className="border-b border-line bg-surface px-5 py-2.5 text-center text-[0.9375rem] text-ink-soft">
          Draft. These pages need the owner’s details and a legal review before they are published.
        </p>
      )}
      <header className="frame flex flex-wrap items-center justify-between gap-x-8 gap-y-2 pt-4 pb-3 sm:pb-0">
        <Link to="/" className="flex items-center gap-2.5 text-lg font-bold tracking-[-0.01em]">
          <Mark className="size-8" />
          Taughtly
        </Link>
        <nav aria-label="Main" className="-mx-3 flex gap-1">
          <Link to="/privacy" className="nav-link">
            Privacy
          </Link>
          <Link to="/terms" className="nav-link">
            Terms
          </Link>
          <Link to="/support" className="nav-link">
            Support
          </Link>
        </nav>
      </header>
      <div className="frame flex grow flex-col">
        <main id="content" className="trail grow pt-10 pl-(--trail-room) sm:pt-20">
          {children}
        </main>
        <footer className="pb-10 text-[0.9375rem] text-ink-soft">
          <div className="trail h-14 pl-(--trail-room)">
            <TrailDot kind="end" className="top-full" />
          </div>
          <p className="-mt-3 pl-(--trail-room)">
            Taughtly is not made or endorsed by Atlassian or Google.
          </p>
        </footer>
      </div>
    </div>
  );
}

/** A part of a page: a line across, tied to the trail by a dot. */
export function Section({
  id,
  title,
  className,
  children,
}: {
  id: string;
  title: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className={cn(
        'relative mt-16 border-t border-line pt-7 [--back:calc(var(--trail-room)-var(--trail-x))]',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="absolute -top-px -left-(--back) h-px w-(--back) bg-line"
      />
      <span
        aria-hidden="true"
        className="absolute top-0 -left-(--back) size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent"
      />
      <h2 id={id}>{title}</h2>
      {children}
    </section>
  );
}

/** A long page of text with its own table of contents. */
export function Article({
  title,
  intro,
  sections,
  dated,
}: {
  title: string;
  intro: ReactNode;
  sections: { id: string; title: string; body: ReactNode }[];
  dated?: boolean;
}) {
  return (
    <Page>
      <div className="grid gap-x-16 gap-y-8 lg:grid-cols-[minmax(0,42rem)_1fr]">
        <div className="lg:col-start-1">
          <h1 className="title text-4xl sm:text-5xl">{title}</h1>
          {dated && (
            <p className="mt-3 text-ink-soft">
              In effect from {EFFECTIVE_DATE ?? <Missing>date to be added</Missing>}
            </p>
          )}
          <div className="prose mt-5 text-lg text-ink-soft">{intro}</div>
        </div>
        <nav aria-label="On this page" className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <div className="lg:sticky lg:top-8">
            <h2 className="label-mono">On this page</h2>
            <ul className="mt-3">
              {sections.map((section) => (
                <li key={section.id}>
                  <a href={`#${section.id}`} className="toc-link">
                    {section.title}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </nav>
        <div className="prose [&>:first-child]:mt-4 lg:col-start-1">
          {sections.map(({ id, title, body }) => (
            <Section key={id} id={id} title={title}>
              {body}
            </Section>
          ))}
        </div>
      </div>
    </Page>
  );
}

/** Stands in for something only the owner can supply, and is meant to be noticed. */
export function Missing({ children }: { children: ReactNode }) {
  return <mark className="missing">[{children}]</mark>;
}

export function SupportAddress() {
  if (!SUPPORT_EMAIL) return <Missing>support address to be added</Missing>;
  return <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>;
}
