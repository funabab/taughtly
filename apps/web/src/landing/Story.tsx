import {
  ArrowRight02Icon,
  ArrowUp02Icon,
  CheckmarkCircle02Icon,
  Globe02Icon,
  Link01Icon,
  Tick02Icon,
} from '@hugeicons/core-free-icons';
import { Badge, Busy, cn, Icon, Mark } from '@taughtly/shared-ui';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Scene, Shine } from './motion';
import { SITE, Title, TraceDown } from './parts';
import { type Curve, type Point, Strands } from './Strands';

/** One example on the left, and the skill it becomes on the right. */
export function ToSkill() {
  return (
    <section
      id="skill"
      aria-labelledby="skill-title"
      className="wrap trail scroll-mt-10 [--step-room:3.375rem] [--trail-x:2.1875rem] lg:[--step-room:3rem] lg:[--trail-x:1.75rem]"
    >
      <div className="grid gap-x-16 gap-y-5 pb-14 pl-(--step-room) lg:grid-cols-[1.45fr_1fr] lg:items-end lg:pb-20">
        <Title id="skill-title">One example becomes a reusable skill</Title>
        <p className="max-w-[46ch] text-lg text-ink-soft">
          You typed PO-1001; the next person needs a different order. Taughtly turns the value you
          typed into an input and the value you marked into the result. Where the recording is
          unclear, it asks you.
        </p>
      </div>
      <TraceDown />
      <Scene className="grid items-center gap-4 pl-(--step-room) lg:grid-cols-[1fr_auto_1.15fr] lg:gap-6">
        <Recording />
        <span
          aria-hidden="true"
          className="raised m-fade mx-auto inline-flex size-10 items-center justify-center rounded-full text-ink-soft max-lg:rotate-90"
          style={at(0.4)}
        >
          <Icon icon={ArrowRight02Icon} size={18} />
        </span>
        <div className="lifted relative rounded-card p-6 sm:p-8">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xl font-semibold tracking-[-0.02em]">Look up a supplier order</p>
              <p className="mt-1 text-[0.9375rem] text-ink-soft">Made from your recording</p>
            </div>
            <span className="shrink-0 rounded-full bg-wash px-2.5 py-0.5 text-[0.8125rem] text-ink-mid">
              Draft
            </span>
          </div>
          <p className="mt-8 text-[0.9375rem] text-ink-soft">Input, asked every time</p>
          <p className="hollow mt-2 flex h-14 items-center rounded-control px-4 text-lg">
            <span className="grid *:col-start-1 *:row-start-1">
              <span className="m-fade font-semibold" style={at(1.15)}>
                Order number
              </span>
              <span aria-hidden="true" className="m-during" style={at(0.65, 1.1)}>
                <Lifted>PO-1001</Lifted>
              </span>
            </span>
          </p>
          <p className="mt-6 text-[0.9375rem] text-ink-soft">Result, read from the page</p>
          <p className="m-rise mt-1.5 text-lg font-semibold" style={at(1.2)}>
            Delivery status
          </p>
          <p className="mt-8 text-[0.9375rem] text-ink-soft">
            Opens only {SITE}. Reads the page and changes nothing.
          </p>
          <Shine />
        </div>
      </Scene>
    </section>
  );
}

const at = (time: number, until?: number) =>
  ({ '--at': `${time}s`, '--until': `${until}s` }) as React.CSSProperties;

/** What you did, as the recorder wrote it down: only the two steps that change. */
function Recording() {
  return (
    <div className="rounded-card bg-surface p-6 text-[0.9375rem] sm:p-8">
      <p className="text-ink-soft">Your recording, 5 steps</p>
      <p className="mt-8">
        Type in <span className="font-semibold">Order number</span>
      </p>
      <p className="mt-2 text-lg">
        <Lifted>PO-1001</Lifted>
      </p>
      <p className="mt-6">
        Result <span className="font-semibold">Delivery status</span>
      </p>
      <p className="mt-1.5 text-lg font-semibold">Delivered</p>
      <p className="mt-8 text-ink-soft">The other three steps stay as they are.</p>
    </div>
  );
}

function Lifted({ children }: { children: ReactNode }) {
  return (
    <span className="inline-block rounded-chip bg-ink px-2 py-0.5 text-on-ink shadow-[0_2px_6px_var(--tl-shade)]">
      {children}
    </span>
  );
}

const STATUSES = ['Delivered', 'In transit', 'Delayed'] as const;
/** What the practice site shows for PO-2002. */
const FOUND = 1;

/** The rule for publishing, as something to try. */
export function KnownAnswer() {
  const [expected, setExpected] = useState(FOUND);
  const passed = expected === FOUND;
  const choices = useRef<HTMLFieldSetElement>(null);
  // A choice made before this script loaded raises no event, so read it once.
  useEffect(() => {
    const chosen = choices.current?.querySelector<HTMLInputElement>(':checked');
    if (chosen) setExpected(Number(chosen.value));
  }, []);
  return (
    <section id="test" aria-labelledby="test-title" className="wrap scroll-mt-10">
      <div className="mx-auto max-w-[46rem] text-center">
        <Title id="test-title">Every skill is tested against an answer you know</Title>
        <p className="mx-auto mt-6 max-w-[54ch] text-lg text-balance text-ink-soft">
          Look up a different order yourself and enter what the website shows. A cloud browser runs
          the skill with that order, and it publishes only when both answers match exactly.
        </p>
      </div>
      <Scene className="lifted relative isolate mt-14 overflow-hidden rounded-card">
        <RunLog />
        <div className="grid sm:grid-cols-[1fr_1fr] lg:grid-cols-[1fr_16rem_1fr]">
          <fieldset ref={choices} className="px-6 pt-7 pb-6 sm:px-10 lg:pr-0">
            <legend className="float-left h-12 text-[0.9375rem] text-ink-soft">
              You expect, for order PO-2002
            </legend>
            <div className="clear-both">
              {STATUSES.map((status, index) => (
                <label
                  key={status}
                  className="group flex h-18 cursor-pointer items-center gap-4 text-ink-faint transition-colors duration-150 hover:text-ink-soft has-checked:text-ink"
                >
                  <input
                    type="radio"
                    name="expected"
                    value={index}
                    className="peer sr-only"
                    checked={index === expected}
                    onChange={() => setExpected(index)}
                  />
                  <span
                    aria-hidden="true"
                    className="hollow size-5.5 shrink-0 rounded-full border-2 border-line-strong transition-[border-width,border-color] duration-150 group-has-checked:border-[7px] group-has-checked:border-accent group-hover:border-ink"
                  />
                  <span className="title rounded-chip text-[2rem] whitespace-nowrap peer-focus-visible:outline-2 peer-focus-visible:outline-offset-6 peer-focus-visible:outline-focus lg:text-[2.75rem]">
                    {status}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <Meeting from={expected} />
          <div className="px-6 pt-7 pb-6 sm:px-10 lg:pl-0">
            <p className="h-12 text-[0.9375rem] text-ink-soft">The skill finds</p>
            <p className="title relative flex h-18 items-center text-[2rem] sm:mt-18 lg:text-[2.75rem]">
              <span className="m-rise" style={at(1.35)}>
                {STATUSES[FOUND]}
              </span>
              <span
                aria-hidden="true"
                className="m-gone hollow absolute left-0 h-9 w-44 rounded-control"
                style={at(1.25)}
              />
            </p>
          </div>
        </div>
        <div className="relative p-2">
          <div
            role="status"
            className={cn(
              'flex flex-wrap items-center justify-between gap-x-8 gap-y-3 rounded-control px-4 py-4 transition-colors duration-200 sm:px-8',
              passed
                ? 'bg-ink text-on-ink shadow-[inset_0_1px_0_rgb(255_255_255/0.2)]'
                : 'bg-sunken text-ink shadow-[inset_0_0_0_1.5px_var(--tl-line-strong)]',
            )}
          >
            <p>
              <strong className="mr-2">{passed ? 'Test passed' : 'Test failed'}</strong>
              {passed
                ? 'The website showed exactly what you expected.'
                : `Delivery status: expected “${STATUSES[expected]}”, but found “${STATUSES[FOUND]}”.`}
            </p>
            <p className="flex items-center gap-2 font-semibold">
              {passed && <Icon icon={Tick02Icon} className="m-pop" />}
              {passed ? 'Ready to publish' : 'Can’t be published'}
            </p>
          </div>
          <p
            aria-hidden="true"
            className="m-gone hollow pointer-events-none absolute inset-2 flex items-center gap-4 rounded-control px-4 sm:px-8"
            style={at(2.05)}
          >
            <span className="absolute inset-0 -z-1 rounded-[inherit] bg-sunken" />
            <Busy /> Testing in a cloud browser
          </p>
        </div>
      </Scene>
    </section>
  );
}

const RUN = ['Open /orders', 'Type PO-2002', 'Click Find order', 'Read Delivery status'];

/** What the cloud browser does during the test, step by step. */
function RunLog() {
  return (
    <ol className="grid grid-cols-2 gap-px bg-(--tl-rim) text-[0.8125rem] shadow-[0_1px_0_var(--tl-rim)] sm:text-[0.9375rem] lg:grid-cols-4">
      {RUN.map((step, index) => (
        <li
          key={step}
          className="flex min-h-13 items-center gap-2.5 bg-raised px-3.5 py-2 leading-tight sm:px-6"
        >
          <span className="relative inline-flex size-4.5 shrink-0 items-center justify-center rounded-full shadow-[inset_0_0_0_1.5px_var(--tl-line-strong)]">
            <span
              className="m-pop absolute inset-0 inline-flex items-center justify-center rounded-full bg-accent text-on-accent"
              style={at(0.2 + index * 0.3)}
            >
              <Icon icon={Tick02Icon} size={12} />
            </span>
          </span>
          {step}
        </li>
      ))}
    </ol>
  );
}

/** Two lines that meet when the answers match, and miss each other when they don't. */
function Meeting({ from }: { from: number }) {
  const y = 36 + from * 72;
  const met = from === FOUND;
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 256 216"
      className="mt-19 hidden h-54 w-64 self-start text-ink lg:block"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
    >
      <g
        className="transition-transform duration-300 ease-snap"
        style={{ transform: `translateY(${y}px)` }}
      >
        <g className="m-wipe" style={at(1.4)}>
          <path d="M0 0H122" />
          <circle cx="128" r="7" fill="currentColor" stroke="none" />
        </g>
      </g>
      <path
        d="M134 108H232"
        strokeDasharray={met ? undefined : '2 7'}
        className="m-fade"
        style={at(1.75)}
      />
      {!met && <circle cx="128" cy="108" r="7" />}
    </svg>
  );
}

/** From behind the comment to the right edge, below the text. */
function openPath(
  [comment]: Point[],
  { width, height }: { width: number; height: number },
): Curve | null {
  if (!comment) return null;
  if (width < 1024) {
    return {
      from: { x: width * 0.1, y: comment.y },
      out: { x: width * 0.15, y: height - 20 },
      in: { x: width * 0.7, y: height + 10 },
      to: { x: width + 80, y: height - 150 },
      loose: 40,
    };
  }
  return {
    from: { x: comment.x - 180, y: comment.y + 30 },
    out: { x: comment.x + 60, y: comment.y + 260 },
    in: { x: width - 120, y: comment.y + 260 },
    to: { x: width + 260, y: comment.y - 20 },
    loose: 110,
  };
}

export function Ask() {
  return (
    <section
      id="ask"
      aria-labelledby="ask-title"
      className="relative isolate scroll-mt-10 overflow-x-clip pb-40 lg:pb-48"
    >
      <Scene className="wrap grid gap-x-14 gap-y-12 lg:grid-cols-[1.1fr_1fr] xl:grid-cols-[36rem_1fr] xl:gap-x-20 lg:grid-rows-[auto_1fr]">
        <div className="lg:col-start-2 lg:pt-10">
          <Title id="ask-title">Anyone on your Jira site can ask Rovo</Title>
          <p className="mt-6 max-w-[42ch] text-lg text-ink-soft">
            The Taughtly agent in Rovo finds the skill, asks for what is missing and waits for
            approval before it opens the website. The answer comes back with the address it was read
            from.
          </p>
          <p className="mt-4 max-w-[42ch] text-lg text-ink-soft">
            Name a work item, and the answer is added there as a comment. A run that fails is
            reported as failed, never as an answer.
          </p>
        </div>
        <figure className="relative lg:col-start-1 lg:row-span-2 lg:row-start-1">
          <p className="sr-only">
            In Rovo, someone asks the Taughtly agent to look up a supplier order. It asks for the
            order number, waits for their approval, looks up PO-3003 in a cloud browser and answers
            Delayed, with the address it read. They then ask it to add the result to MOBL-57.
          </p>
          <div className="backdrop backdrop-quiet p-3 sm:p-6">
            <div
              aria-hidden="true"
              className="illustration relative rounded-card text-[0.9375rem] sm:text-base"
            >
              <div className="flex h-13 items-center gap-3 px-5 text-[0.9375rem] shadow-[0_1px_0_var(--tl-rim)] sm:px-8">
                <span aria-hidden="true" className="size-2 rounded-full bg-accent" />
                <span className="font-semibold">Taughtly</span>
                <span className="text-ink-soft">agent in Rovo</span>
              </div>
              <div className="px-5 pt-6 pb-5 sm:px-8">
                <Said time={0.1}>Look up a supplier order</Said>
                <p className="m-rise mt-5" style={at(0.55)}>
                  Which order number should I look up?
                </p>
                <Said className="mt-5" time={1}>
                  PO-3003
                </Said>
                <div
                  className="m-rise raised mt-5 max-w-[24rem] overflow-hidden rounded-control"
                  style={at(1.4)}
                >
                  <p className="px-4 pt-3.5 pb-3">
                    Run <strong>Look up a supplier order</strong> with order number PO-3003?
                  </p>
                  <p className="relative flex h-11 items-center gap-2 bg-canvas/70 px-4 text-ink-soft">
                    <span className="m-fade flex items-center gap-2" style={at(2.05)}>
                      <Icon icon={CheckmarkCircle02Icon} /> Approved by you
                    </span>
                    <span
                      aria-hidden="true"
                      className="m-gone absolute left-4 text-ink"
                      style={at(1.95)}
                    >
                      Waiting for your approval
                    </span>
                  </p>
                </div>
                <p className="relative mt-5 h-6 text-[0.9375rem] text-ink-soft">
                  <span className="m-fade flex items-center gap-2.5" style={at(3)}>
                    <Icon icon={Globe02Icon} size={16} /> Looked it up in a cloud browser
                  </span>
                  <span
                    aria-hidden="true"
                    className="m-during absolute inset-0 flex items-center gap-2.5"
                    style={at(2.15, 2.9)}
                  >
                    <Busy /> Looking it up in a cloud browser
                  </span>
                </p>
                <div className="m-rise mt-5" style={at(3.05)}>
                  <p className="text-ink-soft">The delivery status of PO-3003 is</p>
                  <p className="title lit mt-1 text-6xl sm:text-7xl">Delayed</p>
                  <p className="mt-4 flex items-start gap-2 font-mono text-[0.8125rem] text-ink-soft">
                    <Icon icon={Link01Icon} size={16} className="mt-0.5" />
                    <span className="wrap-anywhere">{SITE}/orders</span>
                  </p>
                </div>
                <Said className="mt-6" time={3.7}>
                  Add that result to MOBL-57
                </Said>
                <div
                  aria-hidden="true"
                  className="hollow mt-6 flex h-12 items-center justify-between rounded-control pr-2 pl-4 text-ink-faint"
                >
                  Write a message
                  <span className="raised inline-flex size-8 items-center justify-center rounded-chip text-ink-soft">
                    <Icon icon={ArrowUp02Icon} size={16} />
                  </span>
                </div>
              </div>
              <Shine />
            </div>
          </div>
          {/* The result travels to the work item. */}
          <span
            aria-hidden="true"
            className="m-grow absolute origin-left bg-ink [--for:400ms] max-lg:hidden lg:bottom-54 lg:left-full lg:h-0.5 lg:w-14 xl:w-20"
            style={at(4)}
          />
          <span
            aria-hidden="true"
            className="absolute top-full left-7 h-12 w-0.5 bg-trail lg:hidden"
          />
        </figure>
        <Comment />
      </Scene>
      <Strands curve={openPath} />
    </section>
  );
}

/** The work item, with the comment a run leaves on it, word for word. */
function Comment() {
  return (
    <div
      data-strand=""
      className="backdrop backdrop-quiet relative max-w-[27rem] self-start p-3 sm:p-5 lg:w-full"
    >
      <p className="sr-only">
        The comment on MOBL-57: Look up a supplier order, verified result. Delivery status Delayed,
        order number PO-3003, with its source, the time it was read and the run.
      </p>
      <div aria-hidden="true">
        <Scene only="(max-width: 1023px)" className="illustration relative rounded-card">
          <div className="px-5 pt-4 pb-5">
            <p className="flex items-center justify-between gap-4 text-[0.9375rem]">
              <span className="font-semibold">MOBL-57</span>
              <Badge className="raised m-fade border-0 max-lg:[--at:0.5s] lg:[--at:4.5s]">
                1 comment
              </Badge>
            </p>
            <span aria-hidden="true" className="mt-4 block h-2 w-4/5 rounded-full bg-wash" />
            <span aria-hidden="true" className="mt-2.5 block h-2 w-1/2 rounded-full bg-wash" />
          </div>
          <div className="p-2 pt-0">
            <div className="m-rise raised rounded-control px-4 pt-3.5 pb-4 text-[0.9375rem] max-lg:[--at:0.3s] lg:[--at:4.35s]">
              <p className="mb-2.5 flex items-center gap-2.5 text-ink-soft">
                <Mark className="size-5" /> New comment
              </p>
              <p>
                <strong>Look up a supplier order</strong> (Taughtly, verified result)
              </p>
              <ul className="mt-2 list-disc pl-5">
                <li>
                  <strong>Delivery status:</strong> Delayed
                </li>
                <li>
                  <strong>Order number:</strong> PO-3003
                </li>
              </ul>
              <p className="wrap-anywhere mt-3 text-ink-soft italic">
                Source: https://{SITE}/orders
                <br />
                Read: 2026-12-21 18:37 UTC
                <br />
                Run: df2abca1…
              </p>
            </div>
          </div>
          <Shine />
        </Scene>
      </div>
    </div>
  );
}

function Said({
  className,
  time,
  children,
}: {
  className?: string;
  time: number;
  children: ReactNode;
}) {
  return (
    <p className={cn('m-rise flex justify-end', className)} style={at(time)}>
      <span className="rounded-card rounded-br-chip bg-ink px-4 py-2.5 text-on-ink shadow-[inset_0_1px_0_rgb(255_255_255/0.2),0_2px_6px_var(--tl-shade)]">
        {children}
      </span>
    </p>
  );
}
