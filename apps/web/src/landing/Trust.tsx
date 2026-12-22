import { Copy01Icon, Download04Icon, Tick02Icon } from '@hugeicons/core-free-icons';
import { Link } from '@tanstack/react-router';
import { cn, Icon } from '@taughtly/shared-ui';

import { RECORDER_URL } from '../site';

import { useCopy } from './motion';
import { Title } from './parts';

const LIFETIMES = [
  ['Connection code', '5 minutes'],
  ['Recorder connection to Jira', '24 hours'],
  ['Recording sent to Jira', '7 days'],
  ['Run and its result', '30 days'],
];

export function Control() {
  return (
    <section id="control" aria-labelledby="control-title" className="flip grain">
      <div className="wrap grid items-center gap-12 py-20 lg:grid-cols-2 lg:gap-24 lg:py-28">
        <div>
          <Title id="control-title">You choose what leaves the tab.</Title>
          <p className="mt-6 max-w-[45ch] text-lg text-ink-mid">
            The recorder stays on one site in one tab. It skips sign-in pages and covers email
            addresses and card numbers before saving each step.
          </p>
          <p className="mt-4 max-w-[45ch] text-lg text-ink-mid">
            Review, hide or delete steps before you press Send. Until then, the recording stays in
            your browser.
          </p>
          <Link to="/privacy" className="link mt-6 inline-block">
            Read the privacy policy
          </Link>
        </div>
        <div>
          <h3 className="text-lg">How long Taughtly keeps your data</h3>
          <dl className="mt-5 divide-y divide-line border-y border-line">
            {LIFETIMES.map(([name, time]) => (
              <div key={name} className="flex justify-between gap-5 py-4">
                <dt className="text-ink-mid">{name}</dt>
                <dd className="shrink-0 font-semibold tabular-nums">{time}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}

const TOOLS = [
  {
    name: 'discover-skills',
    does: 'Finds the skills this person can see that fit their goal',
  },
  {
    name: 'get-skill-details',
    does: 'Says what a skill needs, what it returns and its test status',
  },
  { name: 'run-skill', does: 'Runs a published skill on its website' },
  { name: 'check-run', does: 'Asks again about a run that is still going' },
  {
    name: 'check-change',
    does: 'Reads a change waiting for approval. It cannot approve it',
  },
  {
    name: 'add-result-to-work-item',
    does: 'Adds one comment with a verified result',
  },
  { name: 'check-identity', does: 'Shows which Atlassian user Taughtly acts for' },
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
    <section
      id="admins"
      aria-labelledby="admins-title"
      className="wrap my-24 grid scroll-mt-10 gap-10 lg:my-32 lg:grid-cols-[1fr_1.25fr] lg:gap-20"
    >
      <div>
        <Title id="admins-title">What can a skill do?</Title>
        <p className="mt-5 max-w-[46ch] text-lg text-ink-soft">
          Each skill lists the site it can visit, the steps it takes and the checks the result must
          pass. Read-only skills can sign in with a login stored by a site admin.
        </p>
        <p className="mt-4 max-w-[46ch] text-lg text-ink-soft">
          A skill that changes data can’t sign in. A person must approve the exact change on every
          run. Taughtly blocks payments, deletes and uploads.
        </p>
      </div>
      <div className="min-w-0 divide-y divide-line border-y border-line">
        <details>
          <summary className="py-5 text-lg font-semibold">Inspect the order lookup skill</summary>
          <figure className="min-w-0 pb-6">
            <div className="relative overflow-hidden rounded-card">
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
            </div>
            <figcaption className="relative mt-5 text-[0.9375rem] text-ink-soft">
              The highlighted lines set the skill’s site, its effect and the checks on its result.
            </figcaption>
          </figure>
        </details>
        <details>
          <summary className="py-5 text-lg font-semibold">Explore the MCP tools for agents</summary>
          <p className="mb-5 text-ink-soft">
            Rovo and other agents use these tools in the Jira app. Taughtly is open source under
            Apache 2.0.
          </p>
          <dl className="text-[0.9375rem]">
            {TOOLS.map(({ name, does }) => (
              <div
                key={name}
                className="grid gap-x-8 gap-y-1 py-3.5 shadow-[0_1px_0_var(--tl-line)] first:shadow-[0_-1px_0_var(--tl-line),0_1px_0_var(--tl-line)] sm:grid-cols-[15rem_1fr]"
              >
                <dt className="font-mono text-[0.875rem] leading-6 text-ink">{name}</dt>
                <dd className="text-ink-soft">{does}</dd>
              </div>
            ))}
          </dl>
        </details>
      </div>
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
  return (
    <section
      id="install"
      aria-labelledby="install-title"
      className="wrap scroll-mt-10 border-t border-line pt-20 lg:pt-28"
    >
      <div className="grid gap-12 lg:gap-16">
        <div className="sm:text-center">
          <Title id="install-title">Install the recorder</Title>
          <p className="mt-5 text-lg text-ink-soft">
            Chrome 116 or later on a computer. It takes about three minutes.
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
        <div>
          <ol className="install-steps grid gap-6 text-ink-mid sm:grid-cols-2 lg:grid-cols-4 lg:gap-9">
            <li>
              Unzip the recorder and keep the folder somewhere permanent. Chrome runs the extension
              from that folder.
            </li>
            <li>
              Open <CopyAddress /> in Chrome and turn on <strong>Developer mode</strong>.
            </li>
            <li>
              Choose <strong>Load unpacked</strong>, select the folder containing manifest.json and
              pin Taughtly Recorder.
            </li>
            <li>
              In Jira, open Apps, then Taughtly, and get a connection code. You can record and copy
              steps without connecting.
            </li>
          </ol>
          <Link to="/support" className="link mt-8 block w-fit sm:mx-auto">
            Get help with installation
          </Link>
        </div>
      </div>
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
