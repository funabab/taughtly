import {
  Comment01Icon,
  Copy01Icon,
  Download04Icon,
  FileSearchIcon,
  PlayIcon,
  Search01Icon,
  Tick02Icon,
  Time04Icon,
} from '@hugeicons/core-free-icons';
import { Link } from '@tanstack/react-router';
import { cn, Icon } from '@taughtly/shared-ui';
import type { ReactNode } from 'react';
import { RECORDER_URL } from '../site';
import { DeveloperMode, EnterCode, Limits, RightFolder, Unzip } from './drawings';
import { Scene, Shine, useCopy } from './motion';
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
    <section
      id="control"
      aria-labelledby="control-title"
      className="flip grain relative isolate overflow-hidden"
    >
      <div className="wrap pt-24 pb-24 lg:pt-36 lg:pb-32">
        <h2 id="control-title" className="sr-only">
          You decide what it sees
        </h2>
        <Scene>
          <p className="title max-w-[22ch] text-[clamp(2rem,8.4vw,3rem)] leading-[1.16] text-pretty lg:max-w-none lg:text-[4.25rem] lg:leading-[1.14]">
            It records one tab, on the site you choose, until you press Stop. Your{' '}
            <Bar time={0.3}>email</Bar> and <Bar time={0.6}>card number</Bar> are covered before a
            step is saved. Nothing leaves your browser until you press Send.
          </p>
        </Scene>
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
          <Scene>
            <h3 className="text-lg">How long things last</h3>
            <dl className="mt-4 space-y-1.5">
              {LIFETIMES.map(({ name, time, share }, index) => (
                <div
                  key={name}
                  className="raised grid grid-cols-[1fr_auto] gap-x-6 gap-y-3.5 rounded-control px-4 pt-3.5 pb-4 sm:px-5"
                >
                  <dt>{name}</dt>
                  <dd className="font-semibold tabular-nums">{time}</dd>
                  <div aria-hidden="true" className="hollow col-span-2 h-2 rounded-full">
                    <div
                      className="h-full min-w-2 overflow-hidden rounded-full"
                      style={{ width: `${share * 100}%` }}
                    >
                      <div
                        className="m-travel h-full rounded-full bg-ink"
                        style={{ '--at': `${0.1 + index * 0.06}s` } as React.CSSProperties}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </dl>
          </Scene>
        </div>
      </div>
    </section>
  );
}

/** A value that is covered as you watch. */
function Bar({ time, children }: { time: number; children: ReactNode }) {
  return (
    <span className="relative inline-block rounded-[0.08em] px-[0.22em] leading-[1.02]">
      {children}
      <span
        aria-hidden="true"
        className="m-wipe covered absolute inset-0 rounded-[inherit] px-[0.22em] py-0 leading-[1.02] font-medium"
        style={{ '--at': `${time}s`, '--for': '420ms' } as React.CSSProperties}
      >
        {children}
      </span>
    </span>
  );
}

const TOOLS = [
  {
    icon: Search01Icon,
    name: 'discover-skills',
    does: 'Finds the skills this person can see that fit their goal',
  },
  {
    icon: FileSearchIcon,
    name: 'get-skill-details',
    does: 'Says what a skill needs, what it returns and its test status',
  },
  { icon: PlayIcon, name: 'run-skill', does: 'Runs a published skill on its website' },
  { icon: Time04Icon, name: 'check-run', does: 'Asks again about a run that is still going' },
  {
    icon: Comment01Icon,
    name: 'add-result-to-work-item',
    does: 'Adds one comment with a verified result',
  },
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
        </div>
        <figure className="pool relative isolate min-w-0 self-start">
          <div className="lifted relative overflow-hidden rounded-card">
            <div className="flex h-11 items-end bg-sunken pl-3 text-[0.8125rem]">
              <p className="flex h-9 items-center gap-2 rounded-t-lg bg-surface px-4 font-mono text-ink-mid">
                <span aria-hidden="true" className="font-semibold text-ink-soft">
                  {'{}'}
                </span>
                supplier-order-status.json
              </p>
            </div>
            <pre className="overflow-x-auto bg-surface py-4 font-mono text-xs leading-[1.9]">
              <code className="inline-block min-w-full">
                {CONTRACT.map(([text, depth, strong], index) => (
                  <span
                    key={text}
                    className={cn(
                      'block pr-5',
                      strong
                        ? 'bg-ink/6 shadow-[inset_2px_0_0_var(--tl-ink)]'
                        : 'shadow-[inset_2px_0_0_transparent]',
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className="mr-4 inline-block w-10 text-right text-ink-faint select-none"
                    >
                      {index + 1}
                    </span>
                    {'  '.repeat(depth)}
                    <Code strong={!!strong}>{text}</Code>
                    {'\n'}
                  </span>
                ))}
              </code>
            </pre>
            <Shine />
          </div>
          <figcaption className="relative mt-5 text-[0.9375rem] text-ink-soft">
            One of our examples, shortened. The highlighted lines are its limits: which site, what
            it may do and what must be true of the result.
          </figcaption>
        </figure>
      </div>
      <h3 className="mt-16 text-lg lg:mt-20">What agents can call</h3>
      <dl className="lifted relative mt-4 grid gap-px rounded-card p-2 lg:grid-cols-5">
        {TOOLS.map(({ icon, name, does }) => (
          <div
            key={name}
            className="grid grid-cols-[2.25rem_1fr] content-start items-center gap-x-3.5 gap-y-0.5 bg-canvas/70 p-2.5 text-[0.9375rem] max-lg:first:rounded-t-control max-lg:last:rounded-b-control lg:block lg:p-4 lg:first:rounded-l-control lg:last:rounded-r-control"
          >
            <span
              aria-hidden="true"
              className="raised row-span-2 inline-flex size-9 items-center justify-center rounded-control text-ink-mid lg:mb-6"
            >
              <Icon icon={icon} />
            </span>
            <dt className="font-mono text-[0.8125rem] leading-6 whitespace-nowrap">{name}</dt>
            <dd className="text-ink-soft lg:mt-1 lg:text-sm">{does}</dd>
          </div>
        ))}
        <Shine />
      </dl>
      <p className="relative mt-5 text-[0.9375rem] text-ink-soft">
        The Jira app also declares these tools over MCP. Taughtly is licensed under Apache 2.0.
      </p>
    </section>
  );
}

/** Names in the file are quieter than what they are set to. */
function Code({ strong, children }: { strong: boolean; children: string }) {
  return children.split(/("[\w-]+"(?=:))/).map((part, index) => (
    <span
      key={index}
      className={index % 2 ? 'text-ink-soft' : strong ? 'font-medium text-ink' : 'text-ink-mid'}
    >
      {part}
    </span>
  ));
}

/** The four things a person does, from docs/install-recorder.md. */
export function Install() {
  const steps = [
    {
      title: 'Get the zip',
      picture: <Unzip />,
      text: RECORDER_URL ? (
        <>
          <a href={RECORDER_URL} download className="link">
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
          Type <CopyAddress /> in the address bar and turn on Developer mode.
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
      <div className="grid items-end gap-x-16 gap-y-6 lg:grid-cols-[1.6fr_1fr]">
        <Title id="install-title">Install it by hand, for now</Title>
        <div>
          <p className="max-w-[42ch] text-lg text-ink-soft">
            Taughtly is in development, and a Chrome Web Store listing is planned. You need Chrome
            116 or later on a computer, and about three minutes.
          </p>
          {RECORDER_URL && (
            <a href={RECORDER_URL} download className="button-main group mt-6">
              <Icon
                icon={Download04Icon}
                className="transition-transform duration-150 ease-snap group-hover:translate-y-0.5"
              />
              Download the recorder
            </a>
          )}
        </div>
      </div>
      <Scene className="mt-14 lg:mt-20">
        <ol className="grid gap-x-4 gap-y-10 lg:grid-cols-4">
          {steps.map(({ title, text, picture }, index) => (
            <li key={title} className="relative max-lg:pl-12 lg:pt-10">
              {index < steps.length - 1 && (
                <span
                  aria-hidden="true"
                  className="m-grow install-line [--for:360ms]"
                  style={{ '--at': `${0.1 + index * 0.3}s` } as React.CSSProperties}
                />
              )}
              <span
                aria-hidden="true"
                className={cn(
                  'absolute rounded-full bg-accent max-lg:top-3.5 max-lg:left-3 max-lg:-translate-x-1/2 max-lg:-translate-y-1/2 lg:top-0 lg:left-0 lg:-translate-y-1/2',
                  index === steps.length - 1 ? 'size-5' : 'size-3',
                )}
              />
              <div className="lifted relative h-full rounded-card p-2">
                <div className="hollow flex justify-center rounded-control px-4 py-7">
                  {picture}
                </div>
                <h3 className="mt-5 px-3 text-xl tracking-[-0.02em]">{title}</h3>
                <p className="mt-1.5 px-3 pb-4 text-[0.9375rem] text-ink-soft">{text}</p>
                <Shine />
              </div>
            </li>
          ))}
        </ol>
      </Scene>
      <p className="relative mt-10 text-ink-soft">
        Something not working?{' '}
        <Link to="/support" className="link">
          Support
        </Link>{' '}
        has the answers to common problems.
      </p>
    </section>
  );
}

/** Browsers don't let a page link to this address, so it can be copied instead. */
function CopyAddress() {
  const address = 'chrome://extensions';
  const { copied, copy } = useCopy(address);
  return (
    <button
      type="button"
      onClick={copy}
      className="code pressable relative z-3 inline-flex items-center gap-1.5 text-ink hover:bg-line"
    >
      {address}
      <span aria-hidden="true" className="grid *:col-start-1 *:row-start-1">
        <Icon
          icon={Copy01Icon}
          size={14}
          className={cn('transition-[opacity,scale] duration-150', copied && 'scale-90 opacity-0')}
        />
        <Icon
          icon={Tick02Icon}
          size={14}
          className={cn('transition-[opacity,scale] duration-150', !copied && 'scale-90 opacity-0')}
        />
      </span>
      <span role="status" className="sr-only">
        {copied ? 'Copied' : 'Copy'}
      </span>
    </button>
  );
}
