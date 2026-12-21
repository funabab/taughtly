import { Link } from '@tanstack/react-router';
import { cn } from '@taughtly/shared-ui';
import type { ReactNode } from 'react';
import { RECORDER_URL } from '../site';
import { DeveloperMode, EnterCode, Limits, RightFolder, Unzip } from './drawings';
import { Title } from './parts';

/** How long each thing lives, as a share of the longest, which is 30 days. */
const LIFETIMES = [
  { name: 'A connection code', time: '5 minutes', share: 0 },
  { name: 'The recorder’s connection to Jira', time: '24 hours', share: 1 / 30 },
  { name: 'A recording you sent', time: '7 days', share: 7 / 30 },
  { name: 'A run and its result', time: '30 days', share: 1 },
];

/** The promise about privacy, set large with its secrets barred out, in the opposite theme. */
export function Control() {
  return (
    <section id="control" aria-labelledby="control-title" className="flip relative">
      <div className="wrap pt-24 pb-24 lg:pt-36 lg:pb-32">
        <h2 id="control-title" className="sr-only">
          You decide what it sees
        </h2>
        <p className="title max-w-[22ch] text-[clamp(2rem,8.4vw,3rem)] leading-[1.16] text-pretty lg:max-w-none lg:text-[4.25rem] lg:leading-[1.14]">
          It records one tab, on the site you choose, until you press Stop. Your <Bar>email</Bar>{' '}
          and <Bar>card number</Bar> are covered before a step is saved. Nothing leaves your browser
          until you press Send.
        </p>
        <div className="mt-20 grid gap-x-20 gap-y-14 lg:mt-28 lg:grid-cols-[22rem_1fr]">
          <div className="space-y-4 text-lg text-ink-soft">
            <p>
              Sign-in pages are skipped. Covering is automatic and can miss things, so you check the
              steps and hide or delete any of them before you send.
            </p>
            <p>
              The{' '}
              <Link to="/privacy" className="link">
                privacy policy
              </Link>{' '}
              lists everything that is collected.
            </p>
          </div>
          <div>
            <h3 className="text-lg">How long things last</h3>
            <dl className="mt-4">
              {LIFETIMES.map(({ name, time, share }) => (
                <div
                  key={name}
                  className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-3 border-t border-line pt-4 pb-6"
                >
                  <dt>{name}</dt>
                  <dd className="font-semibold tabular-nums">{time}</dd>
                  <div aria-hidden="true" className="relative col-span-2 mr-1.5 h-2.5">
                    <span
                      className="absolute top-1/2 left-0 h-0.5 -translate-y-1/2 bg-ink"
                      style={{ width: `${share * 100}%` }}
                    />
                    <span
                      className="absolute top-0 size-2.5 rounded-full bg-ink"
                      style={{ left: `calc(${share * 100}% - ${share * 0.3}rem)` }}
                    />
                  </div>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </div>
    </section>
  );
}

function Bar({ children }: { children: ReactNode }) {
  return (
    <span className="covered rounded-[0.08em] px-[0.22em] py-0 leading-[1.02] font-medium">
      {children}
    </span>
  );
}

const TOOLS = [
  { name: 'discover-skills', does: 'Finds the skills this person can see that fit their goal' },
  {
    name: 'get-skill-details',
    does: 'Says what a skill needs, what it returns and its test status',
  },
  { name: 'run-skill', does: 'Runs a published skill on its website' },
  { name: 'check-run', does: 'Asks again about a run that is still going' },
  { name: 'add-result-to-work-item', does: 'Adds one comment with a verified result' },
];

/** Shortened from examples/skills/supplier-order-status.json. */
const CONTRACT: [text: string, depth: number, strong?: boolean][] = [
  ['"title": "Supplier order status",', 0, true],
  ['"allowed_origins": ["https://portal.example"],', 0, true],
  ['"effect": "read_only",', 0, true],
  ['"nodes": [', 0],
  ['{ "op": "navigate", "path": "/orders" },', 1],
  ['{ "op": "fill",', 1],
  ['"locator": { "label": "Order number" },', 2],
  ['"value": { "ref": "input.order_id" } },', 2],
  ['{ "op": "click",', 1],
  ['"locator": { "role": "button", "name": "Find order" } },', 2],
  ['{ "op": "extract",', 1],
  ['"mapping": { "status": { "test_id": "order-status" } } }', 2],
  ['],', 0],
  ['"assertions": [', 0, true],
  ['{ "op": "equal",', 1, true],
  ['"left": { "ref": "output.order_id" },', 2, true],
  ['"right": { "ref": "input.order_id" } }', 2, true],
  [']', 0, true],
];

/** For the people who have to say yes to it. */
export function Contract() {
  return (
    <section id="admins" aria-labelledby="admins-title" className="wrap scroll-mt-10">
      <div className="grid gap-x-14 gap-y-12 lg:grid-cols-[1fr_31rem] xl:grid-cols-[1fr_35rem] xl:gap-x-20">
        <div>
          <Title id="admins-title">Read a skill before you trust it</Title>
          <p className="mt-6 max-w-[46ch] text-lg text-ink-soft">
            A skill names the website it may open, every step it takes and the checks its result
            must pass. Skills can only read for now. One that would save or change something on the
            website is refused.
          </p>
          <Limits />
          <h3 className="mt-12 text-lg">What agents can call</h3>
          <dl className="mt-3">
            {TOOLS.map(({ name, does }) => (
              <div
                key={name}
                className="grid gap-x-6 gap-y-0.5 border-t border-line py-3 text-[0.9375rem] sm:max-lg:grid-cols-[13.5rem_1fr] xl:grid-cols-[13.5rem_1fr]"
              >
                <dt className="font-mono text-sm leading-6">{name}</dt>
                <dd className="text-ink-soft">{does}</dd>
              </div>
            ))}
          </dl>
          <p className="border-t border-line pt-4 text-[0.9375rem] text-ink-soft">
            The Jira app also declares these tools over MCP. Taughtly is licensed under Apache 2.0.
          </p>
        </div>
        <figure className="min-w-0 self-start">
          <div className="lifted overflow-hidden rounded-card border border-line bg-surface">
            <p className="border-b border-line px-5 py-3 font-mono text-[0.8125rem] text-ink-soft">
              supplier-order-status.json
            </p>
            <pre className="overflow-x-auto py-5 font-mono text-xs leading-[1.85]">
              <code>
                {CONTRACT.map(([text, depth, strong], index) => (
                  <span
                    key={text}
                    className={cn('block pr-5', strong ? 'text-ink' : 'text-ink-soft')}
                  >
                    <span
                      aria-hidden="true"
                      className="mr-4 inline-block w-9 text-right text-ink-soft select-none"
                    >
                      {index + 1}
                    </span>
                    {'  '.repeat(depth)}
                    {text}
                    {'\n'}
                  </span>
                ))}
              </code>
            </pre>
          </div>
          <figcaption className="mt-4 text-[0.9375rem] text-ink-soft">
            One of our examples, shortened. The highlighted lines are its limits: which site, what
            it may do and what must be true of the result.
          </figcaption>
        </figure>
      </div>
    </section>
  );
}

/** The four things a person does, from docs/install-recorder.md. */
export function Install() {
  const steps = [
    {
      title: 'Get the zip',
      picture: <Unzip />,
      text: RECORDER_URL ? (
        <>
          <a href={RECORDER_URL} className="link">
            Download the recorder
          </a>{' '}
          and unzip it into a folder that can stay where it is.
        </>
      ) : (
        'Use the link you were given, and unzip it into a folder that can stay where it is.'
      ),
    },
    {
      title: 'Open extensions',
      picture: <DeveloperMode />,
      text: (
        <>
          Type <code className="code">chrome://extensions</code> in the address bar and turn on
          Developer mode.
        </>
      ),
    },
    {
      title: 'Load the folder',
      picture: <RightFolder />,
      text: 'Click Load unpacked and choose the folder that holds manifest.json. Then pin Taughtly Recorder.',
    },
    {
      title: 'Connect it to Jira',
      picture: <EnterCode />,
      text: 'In Jira, open Apps, then Taughtly, and get a code. You can record and copy steps without it.',
    },
  ];
  return (
    <section id="install" aria-labelledby="install-title" className="wrap scroll-mt-10">
      <div className="flex flex-wrap items-end justify-between gap-x-16 gap-y-5">
        <div className="max-w-[40rem]">
          <Title id="install-title">Install it by hand, for now</Title>
        </div>
        <p className="max-w-[42ch] text-lg text-ink-soft">
          Taughtly is in development, and a Chrome Web Store listing is planned. You need Chrome 116
          or later on a computer, and about three minutes.
        </p>
      </div>
      <ol className="mt-14 grid lg:mt-20 lg:grid-cols-4">
        {steps.map(({ title, text, picture }, index) => (
          <li
            key={title}
            className="install-step relative max-lg:pb-12 max-lg:pl-12 lg:pt-10 lg:pr-8"
          >
            <span
              aria-hidden="true"
              className={cn(
                'absolute rounded-full bg-accent max-lg:top-3.5 max-lg:left-3 max-lg:-translate-x-1/2 max-lg:-translate-y-1/2 lg:top-0 lg:left-0 lg:-translate-y-1/2',
                index === steps.length - 1 ? 'size-6' : 'size-3',
              )}
            />
            {picture}
            <h3 className="mt-6 text-xl tracking-[-0.02em]">{title}</h3>
            <p className="mt-2 text-ink-soft">{text}</p>
          </li>
        ))}
      </ol>
      <p className="mt-10 text-ink-soft">
        Something not working?{' '}
        <Link to="/support" className="link">
          Support
        </Link>{' '}
        has the answers to common problems.
      </p>
    </section>
  );
}
