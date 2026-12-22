import { Cancel01Icon, Menu01Icon } from '@hugeicons/core-free-icons';
import { Link } from '@tanstack/react-router';
import { cn, Icon, Mark } from '@taughtly/shared-ui';
import type { ReactNode } from 'react';
import { EFFECTIVE_DATE, IS_DRAFT, SUPPORT_EMAIL } from '../site';

/** The parts of the landing page worth jumping to. */
const SECTIONS = [
  { hash: 'skill', name: 'How it works' },
  { hash: 'more', name: 'Demos' },
  { hash: 'control', name: 'Privacy controls' },
  { hash: 'admins', name: 'For admins' },
];

/** The header and footer every page shares. */
export function Page({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#content" className="skip-link">
        Skip to content
      </a>
      {IS_DRAFT && (
        <div className="border-b border-dashed border-line-strong">
          <p className="wrap flex items-baseline gap-3 py-2.5 text-sm text-ink-soft">
            <span aria-hidden="true" className="size-2 shrink-0 rounded-[1px] bg-ink-soft" />
            Draft. These pages need the owner’s details and a legal review before they are
            published.
          </p>
        </div>
      )}
      <header className="site-header">
        <div className="wrap flex h-16 items-center justify-between gap-x-2">
          <Link
            to="/"
            className="flex items-center gap-2.5 font-display text-xl sm:text-[1.375rem] font-semibold tracking-[-0.03em]"
          >
            <Mark className="size-7 sm:size-8" />
            Taughtly
          </Link>
          <div className="max-lg:hidden">
            <Navigation />
          </div>

          <Link
            to="/"
            hash="install"
            className="pressable rounded-control border border-ink/25 px-3 py-1.5 text-sm font-semibold hover:border-ink max-lg:ml-auto sm:px-4 sm:text-[0.9375rem]"
          >
            Get started
          </Link>
          <details
            className="group lg:hidden"
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.currentTarget.open = false;
                event.currentTarget.querySelector('summary')?.focus();
              }
            }}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget))
                event.currentTarget.open = false;
            }}
          >
            <summary className="grid size-10 list-none place-items-center [&::-webkit-details-marker]:hidden">
              <span className="sr-only">Menu</span>
              <Icon icon={Menu01Icon} size={22} className="group-open:hidden" />
              <Icon icon={Cancel01Icon} size={22} className="hidden group-open:block" />
            </summary>
            <div className="absolute inset-x-0 top-full border-b border-line bg-(--tl-page) px-3 pt-2 pb-4">
              <Navigation />
            </div>
          </details>
        </div>
      </header>
      <main id="content" className="grow overflow-x-clip">
        {children}
      </main>
      <Footer />
    </div>
  );
}

function Navigation() {
  const closeMenu = (event: React.MouseEvent<HTMLAnchorElement>) => {
    const menu = event.currentTarget.closest('details');
    if (menu) menu.open = false;
  };
  return (
    <nav aria-label="Main" className="flex flex-col lg:flex-row lg:items-center lg:gap-x-4">
      {SECTIONS.map(({ hash, name }) => (
        <Link
          onClick={closeMenu}
          key={hash}
          to="/"
          hash={hash}
          activeOptions={{ includeHash: true }}
          className="nav-link"
        >
          {name}
        </Link>
      ))}
      <Link onClick={closeMenu} to="/support" className="nav-link">
        Support
      </Link>
    </nav>
  );
}

function Footer() {
  return (
    <footer className="mt-24 border-t border-line lg:mt-32">
      <div className="wrap grid gap-x-16 gap-y-12 py-14 sm:grid-cols-[1fr_auto]">
        <div>
          <p className="flex items-center gap-2.5 font-display text-xl font-semibold tracking-[-0.03em]">
            <Mark className="size-7 sm:size-8" />
            Taughtly
          </p>
          <p className="mt-4 max-w-[30ch] text-ink-soft">
            Teach AI agents your browser tasks by doing them.
          </p>
        </div>
        <nav aria-label="Footer" className="grid grid-cols-2 gap-x-16 text-[0.9375rem]">
          <ul>
            {[...SECTIONS, { hash: 'install', name: 'Install' }].map(({ hash, name }) => (
              <li key={hash}>
                <Link to="/" hash={hash} className="foot-link">
                  {name}
                </Link>
              </li>
            ))}
          </ul>
          <ul>
            <li>
              <Link to="/support" className="foot-link">
                Support
              </Link>
            </li>
            <li>
              <Link to="/privacy" className="foot-link">
                Privacy
              </Link>
            </li>
            <li>
              <Link to="/terms" className="foot-link">
                Terms
              </Link>
            </li>
          </ul>
        </nav>
      </div>
      <div className="wrap grid gap-x-16 gap-y-3 py-7 text-sm shadow-[0_-1px_0_var(--tl-rim)] text-ink-soft lg:grid-cols-2">
        <p>Licensed under Apache 2.0. Taughtly is not made or endorsed by Atlassian or Google.</p>
        <p>
          Taughtly Recorder’s use of information received from Google APIs will adhere to the{' '}
          <a
            href="https://developer.chrome.com/docs/webstore/program-policies/policies"
            className="link"
          >
            Chrome Web Store User Data Policy
          </a>
          , including the Limited Use requirements.
        </p>
      </div>
    </footer>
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
      <div className="wrap trail grid gap-x-20 gap-y-8 pt-12 pl-(--trail-room) [--trail-room:1.75rem] [--trail-x:0.375rem] sm:pt-20 sm:[--trail-room:3.5rem] sm:[--trail-x:0.875rem] lg:grid-cols-[minmax(0,42rem)_1fr]">
        <div className="lg:col-start-1">
          <h1 className="title text-5xl sm:text-7xl">{title}</h1>
          {dated && (
            <p className="mt-3 text-ink-soft">
              In effect from {EFFECTIVE_DATE ?? <Missing>date to be added</Missing>}
            </p>
          )}
          <div className="prose mt-5 text-lg text-ink-soft">{intro}</div>
        </div>
        <nav aria-label="On this page" className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <div className="lg:sticky lg:top-8">
            <h2 className="text-[0.9375rem]">On this page</h2>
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
