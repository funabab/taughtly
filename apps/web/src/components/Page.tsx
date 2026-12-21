import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { EFFECTIVE_DATE, IS_DRAFT, SUPPORT_EMAIL } from '../site';

export function Page({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#content" className="skip-link">
        Skip to content
      </a>
      {IS_DRAFT && (
        <p className="border-b border-line bg-wash px-5 py-2.5 text-center">
          Draft. These pages need the owner’s details and a legal review before they are published.
        </p>
      )}
      <header className="frame flex flex-wrap items-center justify-between gap-x-8 gap-y-2 py-5">
        <Link to="/" className="flex items-center gap-2.5 text-lg font-bold">
          <img src="/icon.svg" alt="" width={32} height={32} />
          Taughtly
        </Link>
        <nav aria-label="Main" className="-mx-2 flex">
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
      <main id="content" className="frame grow pt-8 pb-20 sm:pt-12">
        {children}
      </main>
      <footer className="border-t border-line py-6 text-ink-soft">
        <p className="frame">Taughtly is not made or endorsed by Atlassian or Google.</p>
      </footer>
    </div>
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
      <div className="grid gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,42rem)_1fr]">
        <div className="lg:col-start-1">
          <h1 className="text-4xl leading-tight font-bold text-balance">{title}</h1>
          {dated && (
            <p className="mt-2 text-ink-soft">
              In effect from {EFFECTIVE_DATE ?? <Missing>date to be added</Missing>}
            </p>
          )}
          <div className="prose mt-5 text-lg">{intro}</div>
        </div>
        <nav aria-label="On this page" className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <div className="lg:sticky lg:top-8">
            <h2 className="font-bold">On this page</h2>
            <ul className="mt-1.5">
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
        <div className="prose lg:col-start-1">
          {sections.map((section) => (
            <section key={section.id} aria-labelledby={section.id}>
              <h2 id={section.id}>{section.title}</h2>
              {section.body}
            </section>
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
