import { Copy01Icon, SquareLock02Icon } from '@hugeicons/core-free-icons';
import { createFileRoute, Link } from '@tanstack/react-router';
import { Card, Icon, type IconSvgElement } from '@taughtly/shared-ui';
import type { ReactNode } from 'react';
import recorder from '../assets/recorder.png';
import recorderDark from '../assets/recorder-dark.png';
import { Page } from '../components/Page';
import { pageHead } from '../site';

export const Route = createFileRoute('/')({
  head: () =>
    pageHead(
      'Taughtly',
      'Taughtly Recorder is a Chrome extension that writes down the steps of a browser task while you do it.',
    ),
  component: Home,
});

function Home() {
  return (
    <Page>
      <h1 className="title text-[2.75rem] leading-[1.04] sm:text-7xl">
        <span className="block">Show a task once.</span> Get it as written steps.
      </h1>
      <p className="mt-6 max-w-[56ch] text-xl leading-relaxed text-ink-soft">
        Taughtly Recorder is a Chrome extension. Do a task on a website as you normally would, and
        it writes down what you clicked, what you typed and the result you were after.
      </p>
      <p className="mt-4 text-[0.9375rem] text-ink-soft">
        Taughtly is in development. A Chrome Web Store listing is planned.
      </p>
      <div className="relative mt-14">
        <div
          aria-hidden="true"
          className="dotted absolute -top-24 bottom-1/4 left-1/2 w-screen -translate-x-1/2 mask-[linear-gradient(transparent,black_45%,transparent)]"
        />
        <div className="relative rounded-sheet border border-line bg-surface p-1.5 shadow-card sm:p-2.5">
          <picture>
            <source srcSet={recorderDark} media="(prefers-color-scheme: dark)" />
            <img
              src={recorder}
              width={1280}
              height={800}
              alt="A sample shop shows an order with its delivery date outlined. Beside it, the recorder lists five steps, from opening the orders page to pressing Find order, and asks for the result to be marked."
              className="h-auto w-full rounded-[1.25rem] border border-line sm:rounded-[1.125rem]"
            />
          </picture>
        </div>
      </div>
      <div className="mt-20 grid gap-4 md:grid-cols-2">
        <Point icon={Copy01Icon} title="Use the steps">
          <p>
            Copy them into a guide, a ticket or a message. Each step names the button or field as it
            appears on the page, so someone else can follow along.
          </p>
          <p>
            You can also send a recording to Taughtly in Jira. We are building that part so AI
            agents can carry out the tasks you have shown.
          </p>
        </Point>
        <Point icon={SquareLock02Icon} title="Choose what it sees">
          <p>
            It records one tab, on the site you choose, and only until you press Stop. Sign-in pages
            are skipped. Card numbers and email addresses are covered before a step is saved, like
            this: <span className="covered">email</span>
          </p>
          <p>
            Nothing leaves your browser until you have checked the steps and pressed Send. Read
            exactly <Link to="/privacy">what is collected and for how long</Link>.
          </p>
        </Point>
      </div>
      <p className="prose mt-12 max-w-[70ch] text-[0.9375rem] text-ink-soft">
        Taughtly Recorder’s use of information received from Google APIs will adhere to the{' '}
        <a href="https://developer.chrome.com/docs/webstore/program-policies/policies">
          Chrome Web Store User Data Policy
        </a>
        , including the Limited Use requirements.
      </p>
    </Page>
  );
}

function Point({
  icon,
  title,
  children,
}: {
  icon: IconSvgElement;
  title: string;
  children: ReactNode;
}) {
  return (
    <Card className="p-6 sm:p-8">
      <Icon icon={icon} size={26} className="text-accent-text" />
      <h2 className="mt-8 text-2xl tracking-[-0.025em]">{title}</h2>
      <div className="prose mt-3 text-ink-soft">{children}</div>
    </Card>
  );
}
