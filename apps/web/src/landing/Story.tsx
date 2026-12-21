import { CheckmarkCircle02Icon, Link01Icon, Tick02Icon } from '@hugeicons/core-free-icons';
import { Badge, cn, Icon } from '@taughtly/shared-ui';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { SITE, Step, Title } from './parts';
import { type Curve, type Point, Strands } from './Strands';

/** One example on the left, and the skill it becomes on the right. */
export function ToSkill() {
  return (
    <section
      id="skill"
      aria-labelledby="skill-title"
      className="wrap trail scroll-mt-10 [--step-room:3.375rem] [--trail-x:2.1875rem] lg:[--step-room:3rem] lg:[--trail-x:1.75rem]"
    >
      <div className="grid gap-x-16 gap-y-5 pb-14 pl-(--step-room) lg:grid-cols-[1.15fr_1fr] lg:items-end lg:pb-20">
        <Title id="skill-title">Your example becomes a blank to fill in</Title>
        <p className="max-w-[46ch] text-lg text-ink-soft">
          You typed PO-1001. The next person needs a different order. Taughtly turns what you typed
          into an input, turns the value you marked into the result, and asks you about anything it
          can’t tell from the recording.
        </p>
      </div>
      <div className="lg:grid lg:grid-cols-[25rem_1fr_31rem]">
        <ol className="lg:pt-6">
          <Step number={1} verb="Open" object="/orders" className="lg:h-13" />
          <Step
            number={2}
            verb="Type in"
            object="Order number"
            value={<Lifted>PO-1001</Lifted>}
            className="lg:h-20"
          />
          <Step number={3} verb="Click" object="Find order" detail="button" className="lg:h-13" />
          <Step number={4} verb="Open" object="/orders" className="lg:h-13" />
          <Step number={5} verb="Result" object="Delivery status" value="Delivered" result />
        </ol>
        <svg
          aria-hidden="true"
          viewBox="0 0 304 340"
          preserveAspectRatio="none"
          className="hidden h-85 w-full overflow-visible text-ink lg:block"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path vectorEffect="non-scaling-stroke" d="M-262 129H60C150 129 130 142 210 142H304" />
          <path vectorEffect="non-scaling-stroke" d="M0 306H60C150 306 130 230 210 230H304" />
        </svg>
        <div className="lifted mt-8 rounded-card border border-line bg-surface max-lg:ml-(--step-room) lg:mt-0">
          <div className="flex items-start justify-between gap-4 px-5 pt-5 pb-5 sm:px-6">
            <div>
              <p className="text-xl font-semibold tracking-[-0.02em]">Look up a supplier order</p>
              <p className="mt-1 font-mono text-[0.8125rem] text-ink-soft">{SITE}</p>
            </div>
            <Badge>Draft</Badge>
          </div>
          <Row name="Input" className="lg:h-24">
            <span className="flex min-h-11 grow items-center justify-between gap-3 rounded-control border-2 border-dashed border-line-strong px-3 whitespace-nowrap">
              Order number
              <span className="text-[0.8125rem] text-ink-soft">Required</span>
            </span>
          </Row>
          <Row name="Result" className="lg:h-20">
            <span className="font-semibold">Delivery status</span>
          </Row>
          <Row name="Website">
            <span>Only {SITE}</span>
          </Row>
          <Row name="Effect">
            <span>Reads the page and changes nothing</span>
          </Row>
        </div>
      </div>
    </section>
  );
}

function Lifted({ children }: { children: ReactNode }) {
  return (
    <span className="inline-block rounded-chip bg-ink px-2 py-0.5 text-on-ink">{children}</span>
  );
}

function Row({
  name,
  className,
  children,
}: {
  name: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        'flex min-h-14 flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-5 py-3 text-[0.9375rem] sm:px-6',
        className,
      )}
    >
      <span className="w-18 shrink-0 text-ink-soft">{name}</span>
      {children}
    </div>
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
        <Title id="test-title">It has to find an answer you already know</Title>
        <p className="mx-auto mt-6 max-w-[54ch] text-lg text-balance text-ink-soft">
          Look up a different order yourself and enter what the website shows. A cloud browser then
          runs the skill. It can be published only when both answers match exactly.
        </p>
      </div>
      <div className="lifted mt-14 overflow-hidden rounded-card border border-line bg-surface">
        <div className="grid sm:grid-cols-[1fr_1fr] lg:grid-cols-[1fr_16rem_1fr]">
          <fieldset ref={choices} className="px-6 pt-7 pb-6 sm:px-10 lg:pr-0">
            <legend className="float-left h-12 text-[0.9375rem] text-ink-soft">
              You expect, for order PO-2002
            </legend>
            <div className="clear-both">
              {STATUSES.map((status, index) => (
                <label
                  key={status}
                  className="group flex h-18 cursor-pointer items-center gap-4 text-ink-soft has-checked:text-ink"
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
                    className="size-5 shrink-0 rounded-full border-2 border-line-strong transition-[border-width,border-color] duration-150 group-has-checked:border-[6px] group-has-checked:border-accent group-hover:border-ink"
                  />
                  <span className="title rounded-chip text-[2rem] whitespace-nowrap peer-focus-visible:outline-2 peer-focus-visible:outline-offset-6 peer-focus-visible:outline-focus lg:text-[2.75rem]">
                    {status}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <Meeting from={expected} />
          <div className="border-line px-6 pt-7 pb-6 max-sm:border-t sm:px-10 lg:pl-0">
            <p className="h-12 text-[0.9375rem] text-ink-soft">The skill finds</p>
            <p className="title flex h-18 items-center text-[2rem] sm:mt-18 lg:text-[2.75rem]">
              {STATUSES[FOUND]}
            </p>
          </div>
        </div>
        <div
          role="status"
          className={cn(
            'flex flex-wrap items-center justify-between gap-x-8 gap-y-4 border-t px-6 py-5 sm:px-10',
            passed ? 'border-ink bg-ink text-on-ink' : 'border-dashed border-line-strong bg-canvas',
          )}
        >
          <p>
            <strong className="mr-2">{passed ? 'Test passed' : 'Test failed'}</strong>
            {passed
              ? 'The website showed exactly what you expected.'
              : `Delivery status: expected “${STATUSES[expected]}”, but found “${STATUSES[FOUND]}”.`}
          </p>
          <p className="flex items-center gap-2 font-semibold">
            {passed && <Icon icon={Tick02Icon} />}
            {passed ? 'Ready to publish' : 'Can’t be published'}
          </p>
        </div>
      </div>
    </section>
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
        <path d="M0 0H122" />
        <circle cx="128" r="7" fill="currentColor" stroke="none" />
      </g>
      <path d="M134 108H232" strokeDasharray={met ? undefined : '2 7'} />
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
      <div className="wrap grid gap-x-14 gap-y-12 lg:grid-cols-[1.1fr_1fr] xl:grid-cols-[36rem_1fr] xl:gap-x-20 lg:grid-rows-[auto_1fr]">
        <div className="lg:col-start-2 lg:pt-10">
          <Title id="ask-title">Now anyone on your site can ask</Title>
          <p className="mt-6 max-w-[42ch] text-lg text-ink-soft">
            Rovo finds the skill, asks for what is missing and waits for approval before it opens
            the website. The answer comes back with the address it was read from.
          </p>
          <p className="mt-4 max-w-[42ch] text-lg text-ink-soft">
            Name a work item, and the answer is added there as a comment. A run that didn’t finish
            is never passed off as a result.
          </p>
        </div>
        <figure className="relative lg:col-start-1 lg:row-span-2 lg:row-start-1">
          <div className="lifted rounded-card border border-line bg-surface p-5 text-[0.9375rem] sm:p-8 sm:text-base">
            <Said>Look up a supplier order</Said>
            <p className="mt-5">Which order number should I look up?</p>
            <Said className="mt-5">PO-3003</Said>
            <div className="mt-5 max-w-[24rem] rounded-control border border-line">
              <p className="px-4 pt-3.5 pb-3">
                Run <strong>Look up a supplier order</strong> with order number PO-3003?
              </p>
              <p className="flex items-center gap-2 border-t border-line px-4 py-2.5 text-ink-soft">
                <Icon icon={CheckmarkCircle02Icon} /> Approved by you
              </p>
            </div>
            <div className="mt-7 border-t border-line pt-6">
              <p className="text-ink-soft">The delivery status of PO-3003 is</p>
              <p className="title mt-1 text-6xl sm:text-7xl">Delayed</p>
              <p className="mt-5 flex items-start gap-2 font-mono text-[0.8125rem] text-ink-soft">
                <Icon icon={Link01Icon} size={16} className="mt-0.5" />
                <span className="wrap-anywhere">{SITE}/orders</span>
              </p>
            </div>
            <Said className="mt-7">Add that result to MOBL-57</Said>
          </div>
          {/* The result travels to the work item. */}
          <span
            aria-hidden="true"
            className="absolute bg-trail max-lg:top-full max-lg:left-7 max-lg:h-12 max-lg:w-0.5 lg:bottom-32 lg:left-full lg:h-0.5 lg:w-14 xl:w-20"
          />
          <figcaption className="mt-6 max-w-[34rem] text-[0.9375rem] text-ink-soft max-lg:pl-14">
            A real run on 21 December 2026, redrawn here with a changed address. Northwind Supply is
            our practice site, and its orders are invented.
          </figcaption>
        </figure>
        <Comment />
      </div>
      <Strands curve={openPath} />
    </section>
  );
}

/** The comment a run leaves on a work item, word for word. */
function Comment() {
  return (
    <div
      data-strand=""
      className="lifted relative max-w-[27rem] self-start rounded-card border border-line bg-surface"
    >
      <p className="flex items-center justify-between gap-4 border-b border-line px-5 py-3 text-[0.9375rem]">
        <span className="font-semibold">MOBL-57</span>
        <span className="text-ink-soft">New comment</span>
      </p>
      <div className="px-5 pt-4 pb-5 text-[0.9375rem]">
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
        <p className="wrap-anywhere mt-3 text-ink-soft">
          Read from {SITE}/orders at{' '}
          <span className="whitespace-nowrap">2026-12-21, 18:37 UTC.</span> Run df2abca1.
        </p>
      </div>
    </div>
  );
}

function Said({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <p className={cn('flex justify-end', className)}>
      <span className="rounded-card rounded-br-chip bg-ink px-4 py-2.5 text-on-ink">
        {children}
      </span>
    </p>
  );
}
