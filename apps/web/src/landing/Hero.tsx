import { PauseIcon, RepeatIcon, Target02Icon, Tick02Icon } from '@hugeicons/core-free-icons';
import { cn, Icon } from '@taughtly/shared-ui';
import { type ReactNode, useCallback, useEffect, useRef } from 'react';
import { useMotionAllowed } from './motion';
import { BrowserBar, SITE, SiteBar } from './parts';
import { type Curve, type Point, Strands } from './Strands';

/** From beside the headline, round the right edge, to behind the window. */
function handPath([stop, actions, frame]: Point[], { width }: { width: number }): Curve | null {
  if (!stop || !actions || !frame) return null;
  if (width < 1024) {
    return {
      from: { x: width + 90, y: actions.y - 70 },
      out: { x: width - 30, y: actions.y - 30 },
      in: { x: width * 0.74, y: actions.y + 40 },
      to: { x: width * 0.5, y: frame.y + 130 },
      loose: 38,
    };
  }
  const right = (width + Math.min(width - 40, 1200)) / 2;
  return {
    from: { x: stop.x + 40, y: stop.y - 10 },
    out: { x: right + 260, y: stop.y - 170 },
    in: { x: right + 40, y: frame.y - 60 },
    to: { x: right - 420, y: frame.y + 220 },
    loose: 96,
  };
}

/** When things happen in the demo, in seconds. */
const AT = {
  field: 1,
  typed: 1.8,
  find: 2.4,
  found: 2.75,
  ask: 3.05,
  mark: 3.95,
  hover: 4.65,
  marked: 5.1,
  end: 5.9,
};
const at = (time: number, until?: number) =>
  ({ '--at': `${time}s`, '--until': `${until}s` }) as React.CSSProperties;

/** Where the pointer is, and when. It arrives at each place just before it is needed. */
const TOUR: [target: string, leaves: number, arrives: number][] = [
  ['field', 0.4, AT.field],
  ['find', 1.75, AT.find],
  ['mark', 3.1, AT.mark],
  ['value', 4.2, AT.hover],
];

function movePointer(stage: HTMLElement) {
  const pointer = stage.querySelector<HTMLElement>('[data-pointer]');
  if (!pointer) return;
  for (const running of pointer.getAnimations()) running.cancel();
  const box = stage.getBoundingClientRect();
  const total = AT.end * 1000;
  let place = `translate(${box.width * 0.42}px, ${box.height * 0.8}px)`;
  const frames: Keyframe[] = [{ offset: 0, opacity: 0, transform: place }];
  const easing = 'cubic-bezier(0.77, 0, 0.175, 1)';
  for (const [name, leaves, arrives] of TOUR) {
    const target = stage.querySelector(`[data-place=${name}]`)?.getBoundingClientRect();
    if (!target) continue;
    frames.push({ offset: leaves / AT.end, opacity: 1, transform: place, easing });
    place = `translate(${target.x - box.x + Math.min(target.width * 0.6, 150)}px, ${target.y - box.y + target.height * 0.55}px)`;
    frames.push({ offset: arrives / AT.end, opacity: 1, transform: place });
    // A press.
    if (name !== 'value') {
      frames.push({ offset: (arrives + 0.08) / AT.end, transform: `${place} scale(0.86)` });
      frames.push({ offset: (arrives + 0.2) / AT.end, transform: place });
    }
  }
  frames.push({ offset: AT.marked / AT.end, opacity: 1, transform: `${place} scale(0.86)` });
  frames.push({ offset: (AT.marked + 0.14) / AT.end, opacity: 1, transform: place });
  frames.push({ offset: (AT.marked + 0.45) / AT.end, opacity: 1, transform: place });
  frames.push({ offset: 1, opacity: 0, transform: place });
  pointer.animate(frames, { duration: total, fill: 'both' });
}

function useDemo() {
  const stage = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    // Where the window opens on the first screen, it waits at its first frame and plays. On a phone
    // it lies lower down: it then rests finished, and is wound back as soon as you start to scroll.
    const windBack = () => {
      if (element.getBoundingClientRect().top > innerHeight * 0.64) element.dataset.scene = 'ready';
    };
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) {
          delete element.dataset.scene;
          addEventListener('scroll', windBack, { once: true, passive: true });
          return;
        }
        seen.disconnect();
        removeEventListener('scroll', windBack);
        if (element.dataset.scene !== 'ready') return;
        element.dataset.scene = 'play';
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches) movePointer(element);
      },
      { rootMargin: '0px 0px -36% 0px' },
    );
    seen.observe(element);
    return () => {
      seen.disconnect();
      removeEventListener('scroll', windBack);
    };
  }, []);
  const replay = useCallback(() => {
    const element = stage.current;
    if (!element) return;
    element.dataset.scene = 'play';
    for (const animation of element.getAnimations({ subtree: true })) {
      if (animation.timeline !== document.timeline) continue;
      animation.currentTime = 0;
      animation.play();
    }
    movePointer(element);
  }, []);
  return { stage, replay };
}

export function Hero() {
  const { stage, replay } = useDemo();
  const canReplay = useMotionAllowed();
  return (
    <section aria-labelledby="promise" className="relative isolate overflow-x-clip">
      <div className="wrap relative z-1 pt-8 lg:pt-7">
        <h1
          id="promise"
          className="title text-[clamp(2.5rem,12vw,4.5rem)] lg:text-[5.25rem] lg:leading-[0.98]"
        >
          <span className="block">
            <span className="lit">Do a task once</span>
            <span className="sr-only">.</span>
            <span
              data-strand=""
              aria-hidden="true"
              className="relative ml-[0.07em] inline-block size-[0.17em] rounded-full bg-accent"
            />
          </span>{' '}
          <span className="lit">Then just ask for it.</span>
        </h1>
        <div className="mt-6 flex flex-wrap items-end gap-x-14 gap-y-8 lg:mt-5">
          <p className="max-w-[33rem] text-lg text-ink-soft sm:text-xl sm:leading-[1.55]">
            <strong className="font-medium text-ink">
              Taughtly records a browser task while you do it and turns it into a tested skill.
            </strong>{' '}
            After that, anyone on your Jira site can ask Rovo, and a cloud browser does the work.
          </p>
          <div data-strand="" className="flex flex-wrap gap-3 lg:pb-2">
            <a href="#install" className="button-main">
              Install the recorder
            </a>
            <a href="#skill" className="button-plain">
              See how it works
            </a>
          </div>
        </div>
      </div>

      <figure className="pool wrap relative isolate mt-12 lg:mt-10">
        <i data-strand="" className="absolute top-0 left-1/2 size-px" />
        <div className="backdrop px-2.5 pt-6 pb-8 sm:px-6 sm:pt-10 sm:pb-12 lg:px-12 lg:pt-12 lg:pb-16">
          <div
            ref={stage}
            data-scene="ready"
            aria-hidden="true"
            className="stage illustration relative rounded-card"
          >
            <div className="overflow-hidden rounded-[inherit] lg:grid lg:grid-cols-[1fr_23.5rem]">
              <Website />
              <Recorder />
            </div>
            <span
              data-pointer=""
              aria-hidden="true"
              className="pointer-events-none absolute top-0 left-0 z-3 origin-top-left opacity-0"
            >
              <svg
                aria-hidden="true"
                width="22"
                height="26"
                viewBox="0 0 22 26"
                className="drop-shadow-md"
              >
                <path
                  d="M2 2v18.5l4.9-4.6 3.2 7.4 3.7-1.6-3.2-7.3h6.7Z"
                  className="fill-ink stroke-canvas"
                  strokeWidth="1.8"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
          </div>
        </div>
        <figcaption className="relative mt-5 flex min-h-9 flex-wrap items-center justify-between gap-x-8 gap-y-2 text-sm text-ink-soft">
          <span className="sr-only">
            A supplier’s order page. The order number PO-1001 is typed, Find order is pressed, and
            the delivery status Delivered is marked. Beside it, the recorder has written the same
            task as five steps.
          </span>
          {canReplay && (
            <button
              type="button"
              onClick={replay}
              className="pressable -mr-2 inline-flex min-h-9 items-center gap-2 rounded-control px-2.5 text-ink-soft hover:text-ink"
            >
              <Icon icon={RepeatIcon} size={16} /> Play it again
            </button>
          )}
        </figcaption>
      </figure>
      <Strands curve={handPath} />
    </section>
  );
}

/** The practice site, as it looks while the task is done and recorded. */
function Website() {
  return (
    <div className="relative min-w-0 bg-canvas">
      <BrowserBar title="Orders - Northwind Supply" path="/orders" />
      <SiteBar />
      <div className="px-5 pt-6 pb-18 text-[0.9375rem] sm:px-8">
        <p className="text-2xl font-semibold tracking-[-0.02em]">Orders</p>
        <p className="mt-4 font-semibold">Order number</p>
        <div className="mt-2 flex gap-2">
          <span
            data-place="field"
            className="hollow relative flex h-11 grow items-center rounded-control px-3.5"
          >
            <span className="m-gone text-ink-faint" style={at(AT.field + 0.2)}>
              PO-0000
            </span>
            <span className="m-type absolute left-3.5" style={at(AT.field + 0.2)}>
              PO-1001
            </span>
            <span
              aria-hidden="true"
              className="m-during absolute inset-0 rounded-[inherit] shadow-[0_0_0_2px_var(--tl-ink)]"
              style={at(AT.field + 0.05, AT.find)}
            />
          </span>
          <span
            data-place="find"
            className="m-press flex h-11 items-center rounded-control bg-ink-mid px-4 font-semibold text-on-ink shadow-[inset_0_1px_0_var(--tl-edge)] dark:bg-wash dark:text-ink"
            style={at(AT.find)}
          >
            Find order
          </span>
        </div>
        <dl
          className="m-rise raised mt-5 grid grid-cols-[1fr_auto] rounded-control px-4 sm:grid-cols-[11rem_1fr] sm:px-5 py-1.5 [&>*]:flex [&>*]:h-10 [&>*]:items-center max-sm:[&>dd]:justify-end [&>dd]:font-semibold [&>dt]:text-ink-soft"
          style={at(AT.found)}
        >
          <dt>Order number</dt>
          <dd>PO-1001</dd>
          <dt>Delivery status</dt>
          <dd>
            <span data-place="value" className="relative sm:-ml-2.5 rounded-chip px-2.5 py-1">
              Delivered
              <span
                aria-hidden="true"
                className="m-fade absolute inset-0 rounded-[inherit] bg-ink/8 shadow-[0_0_0_2px_var(--tl-raised),0_0_0_4px_var(--tl-ink)]"
                style={at(AT.hover)}
              />
            </span>
          </dd>
          <dt>Expected delivery</dt>
          <dd>2026-12-14</dd>
          <dt>Items</dt>
          <dd>3</dd>
        </dl>
      </div>
      {/* What the recorder shows on the page itself. */}
      <p className="absolute inset-x-0 bottom-4 grid justify-items-center text-[0.8125rem] font-semibold *:col-start-1 *:row-start-1">
        <Pill className="m-away" style={at(AT.mark + 0.1, AT.marked + 0.1)}>
          <span className="size-2.5 rounded-full bg-current" /> Taughtly is recording this tab
        </Pill>
        <Pill hidden className="m-during" style={at(AT.mark + 0.1, AT.marked + 0.1)}>
          <span className="size-2.5 rounded-full border-[3px] border-current" /> Click the result,
          or drag over it
        </Pill>
      </p>
    </div>
  );
}

function Pill({
  hidden,
  className,
  style,
  children,
}: {
  hidden?: boolean;
  className: string;
  style: React.CSSProperties;
  children: ReactNode;
}) {
  return (
    <span
      aria-hidden={hidden}
      style={style}
      className={cn(
        'flex items-center gap-2.5 rounded-full bg-ink px-4 py-2 whitespace-nowrap text-on-ink shadow-[0_6px_20px_var(--tl-shade)]',
        className,
      )}
    >
      {children}
    </span>
  );
}

/** The recorder beside it, writing the task down. */
function Recorder() {
  return (
    <div className="flex flex-col bg-sunken p-2 text-[0.9375rem] leading-[1.45]">
      <div className="rounded-card bg-linear-to-b from-record to-[color-mix(in_srgb,var(--tl-record)_88%,var(--tl-line-strong))] px-5 py-4 text-on-record shadow-[0_8px_20px_-8px_var(--tl-shade)]">
        <span className="float-right ml-3 h-5.5 overflow-hidden text-[0.8125rem] leading-5.5 opacity-70">
          <span
            className="m-count block [transform:translateY(-80%)]"
            style={{ '--for': `${AT.end}s` } as React.CSSProperties}
          >
            {['1 step', '2 steps', '3 steps', '4 steps'].map((count) => (
              <span key={count} aria-hidden="true" className="block">
                {count}
              </span>
            ))}
            <span className="block">5 steps</span>
          </span>
        </span>
        <div className="grid *:col-start-1 *:row-start-1">
          <div className="m-away" style={at(AT.mark + 0.1, AT.marked + 0.1)}>
            <PanelTitle>Recording</PanelTitle>
            <p className="mt-1 pl-5.5 opacity-80">{SITE}</p>
          </div>
          <div aria-hidden="true" className="m-during" style={at(AT.mark + 0.1, AT.marked + 0.1)}>
            <PanelTitle>Mark the result</PanelTitle>
            <p className="mt-1 pl-5.5 opacity-80">Click the value on the page.</p>
          </div>
        </div>
      </div>
      <ol className="grow px-3 pt-4 pb-6">
        <RecStep number={1}>
          Open <b>/orders</b>
        </RecStep>
        <RecStep number={2} style={at(AT.typed + 0.1)} value="PO-1001">
          Type in <b>Order number</b>
        </RecStep>
        <RecStep number={3} style={at(AT.find + 0.1)}>
          Click <b>Find order</b>
        </RecStep>
        <RecStep number={4} style={at(AT.found + 0.15)}>
          Open <b>/orders</b>
        </RecStep>
        <li
          className="m-rise raised mt-2 rounded-control px-3.5 py-2.5"
          style={at(AT.marked + 0.1)}
        >
          <p className="text-ink-soft">
            Result <span className="font-semibold text-ink">Delivery status</span>
          </p>
          <p className="text-lg font-bold tracking-[-0.01em]">Delivered</p>
        </li>
      </ol>
      <div className="grid gap-2 font-semibold">
        <div className="grid *:col-start-1 *:row-start-1">
          <p
            className="m-fade flex h-11 items-center gap-2.5 rounded-control bg-wash px-3 font-normal"
            style={at(AT.marked + 0.2)}
          >
            <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent">
              <Icon icon={Tick02Icon} size={14} />
            </span>
            <span>
              Result marked: <strong>Delivered</strong>
            </span>
          </p>
          <span
            aria-hidden="true"
            className="m-gone flex h-11 items-center justify-center gap-2 rounded-control bg-wash"
            style={at(AT.ask)}
          >
            <Icon icon={Target02Icon} /> Mark the result
          </span>
          <span
            data-place="mark"
            aria-hidden="true"
            className="m-during flex h-11 items-center justify-center gap-2 rounded-control bg-accent text-on-accent"
            style={at(AT.ask, AT.mark + 0.1)}
          >
            <Icon icon={Target02Icon} /> Mark the result
          </span>
          <span
            aria-hidden="true"
            className="m-during flex h-11 items-center justify-center gap-2 rounded-control bg-wash"
            style={at(AT.mark + 0.1, AT.marked + 0.1)}
          >
            <Icon icon={Target02Icon} /> Cancel marking
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <span className="flex h-10 items-center justify-center gap-2 rounded-control bg-wash">
            <Icon icon={PauseIcon} /> Pause
          </span>
          <span className="relative flex h-10 items-center justify-center gap-2 rounded-control bg-wash">
            <span className="size-3 rounded-[2px] bg-current" /> Stop
            <span
              aria-hidden="true"
              className="m-fade absolute inset-0 flex items-center justify-center gap-2 rounded-[inherit] bg-accent text-on-accent"
              style={at(AT.marked + 0.3)}
            >
              <span className="size-3 rounded-[2px] bg-current" /> Stop
            </span>
          </span>
        </div>
      </div>
    </div>
  );
}

/** A step as the recorder lists it, without the trail and dots of the real panel. */
function RecStep({
  number,
  value,
  style,
  children,
}: {
  number: number;
  value?: string;
  style?: React.CSSProperties;
  children: ReactNode;
}) {
  return (
    <li className={cn('flex gap-3 py-1.5 [&_b]:font-semibold', style && 'm-rise')} style={style}>
      <span className="w-3 shrink-0 pt-px text-right font-mono text-xs leading-5.5 text-ink-faint tabular-nums">
        {number}
      </span>
      <span>
        {children}
        {value && <span className="block text-ink-mid">{value}</span>}
      </span>
    </li>
  );
}

function PanelTitle({ children }: { children: string }) {
  return (
    <p className="flex items-center gap-2.5 text-xl leading-tight font-semibold tracking-[-0.02em]">
      <span className="size-3 shrink-0 rounded-full bg-current" />
      {children}
    </p>
  );
}
