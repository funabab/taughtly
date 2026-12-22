import display from '@fontsource-variable/schibsted-grotesk/files/schibsted-grotesk-latin-wght-normal.woff2?url';
import { createRootRoute, HeadContent, Link, Outlet, Scripts } from '@tanstack/react-router';
import { Page } from '../components/Page';
import styles from '../styles.css?url';

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { name: 'theme-color', content: '#ebedf0', media: '(prefers-color-scheme: light)' },
      { name: 'theme-color', content: '#111316', media: '(prefers-color-scheme: dark)' },
      { title: 'Taughtly' },
    ],
    links: [
      // The headline is the first thing people read, so its font must not swap in late.
      { rel: 'preload', href: display, as: 'font', type: 'font/woff2', crossOrigin: 'anonymous' },
      { rel: 'stylesheet', href: styles },
      { rel: 'icon', type: 'image/svg+xml', href: '/icon.svg' },
      { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
    ],
  }),
  component: RootDocument,
  notFoundComponent: NotFound,
});

function NotFound() {
  return (
    <Page>
      <section className="wrap grid min-h-[60dvh] content-center py-24">
        <h1 className="title lit text-5xl sm:text-6xl">Not found</h1>
        <p className="mt-5 max-w-[42ch] text-lg text-ink-soft">
          There is no page at this address. It may have moved, or the link may have a typo.
        </p>
        <p className="mt-9 flex flex-wrap gap-3">
          <Link to="/" className="button-main">
            Go to the home page
          </Link>
          <Link to="/support" className="button-plain">
            Support
          </Link>
        </p>
      </section>
    </Page>
  );
}

function RootDocument() {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        <Outlet />
        <Scripts />
      </body>
    </html>
  );
}
