import { PauseIcon } from '@hugeicons/core-free-icons';
import { Badge, Icon, TrailDot } from '@taughtly/shared-ui';
import { SITE, Step } from './parts';
import { type Curve, type Point, Strands } from './Strands';

/** From the full stop of the headline, over the page being used, to the step it became. */
function handPath(points: Point[], { width }: { width: number }): Curve[] {
  const [start, field, press, pressed, result, panel, step] = points;
  if (!start || !field || !press || !pressed || !result || !panel || !step) return [];
  const wide = width >= 1024;
  const right = (width + Math.min(width - 40, 1200)) / 2;
  return [
    {
      from: start,
      out: { x: right + (wide ? 380 : 160), y: start.y - (wide ? 190 : 50) },
      in: wide
        ? { x: field.x + 560, y: field.y - 30 }
        : { x: field.x + 220, y: field.y - (field.y - start.y) * 0.2 },
      to: field,
      loose: wide ? 135 : 52,
      draw: 1.1,
      rest: 0.12,
    },
    {
      from: field,
      out: { x: field.x + (press.x - field.x) * 0.3, y: field.y + 16 },
      in: { x: field.x + (press.x - field.x) * 0.7, y: field.y + 16 },
      to: press,
      loose: 5,
      draw: 0.35,
      rest: 0.15,
    },
    {
      from: pressed,
      out: { x: pressed.x + (wide ? 44 : 26), y: pressed.y + 6 },
      in: { x: result.x + (wide ? 44 : 30), y: result.y - 26 },
      to: result,
      loose: wide ? 9 : 7,
      draw: 0.4,
      rest: 0.12,
    },
    wide
      ? {
          from: result,
          out: { x: result.x + 34, y: result.y + 34 },
          in: { x: step.x - 34, y: step.y + 60 },
          to: step,
          loose: 8,
          draw: 0.5,
        }
      : {
          // The recorder is below the page here, so the line drops into the top of its trail.
          from: result,
          out: { x: result.x + 40, y: panel.y - 30 },
          in: { x: panel.x, y: panel.y - 110 },
          to: panel,
          loose: 16,
          draw: 0.5,
        },
  ];
}

export function Hero() {
  return (
    <section aria-labelledby="promise" className="relative isolate overflow-x-clip">
      <div className="wrap relative z-10 pt-12 sm:pt-16">
        <h1
          id="promise"
          className="title text-[clamp(2.5rem,12.4vw,4.5rem)] lg:text-[6.25rem] lg:leading-[0.98]"
        >
          <span className="block">
            Do a task once
            <span className="sr-only">.</span>
            <span
              data-strand=""
              aria-hidden="true"
              className="relative ml-[0.07em] inline-block size-[0.17em] record-dot"
            />
          </span>{' '}
          Then just ask for it.
        </h1>
        <p className="mt-7 max-w-[31rem] text-lg text-ink-soft sm:text-xl">
          Taughtly records a browser task while you do it and turns it into a tested skill. After
          that, anyone on your Jira site can ask Rovo, and a cloud browser does the work.
        </p>
        <div className="mt-9 flex flex-wrap gap-3">
          <a href="#install" className="button-main">
            Install the recorder
          </a>
          <a href="#skill" className="button-plain">
            See how it works
          </a>
        </div>
      </div>

      <figure className="wrap mt-14 lg:mt-16">
        <div className="lifted overflow-hidden rounded-card border border-line bg-surface lg:grid lg:grid-cols-[1fr_23.5rem]">
          <div className="min-w-0 lg:border-r lg:border-line">
            <div className="flex h-11 items-center gap-3 border-b border-line bg-canvas px-4">
              <span aria-hidden="true" className="flex gap-1.5">
                <i className="size-2.5 rounded-full bg-line" />
                <i className="size-2.5 rounded-full bg-line" />
                <i className="size-2.5 rounded-full bg-line" />
              </span>
              <span className="truncate rounded-control bg-wash px-3 py-1 font-mono text-xs text-ink-soft">
                {SITE}/orders
              </span>
            </div>
            <div className="px-5 pt-8 pb-10 sm:px-12 sm:pt-12">
              <p className="text-2xl font-semibold tracking-[-0.02em]">Orders</p>
              <p className="mt-7 text-[0.9375rem] font-semibold">Order number</p>
              <div className="mt-2 flex gap-2.5">
                <span className="relative flex h-12 grow items-center rounded-control border border-line-strong px-3.5">
                  <span className="hero-type [--at:0.95s]">PO-1001</span>
                  <i data-strand="" className="absolute top-1/2 left-[5.75rem] size-px" />
                </span>
                <span className="hero-press relative flex h-12 items-center rounded-control bg-wash px-4 font-semibold [--at:1.5s]">
                  Find order
                  <i data-strand="" className="absolute top-1/2 left-0 size-px" />
                  <i data-strand="" className="absolute top-1/2 left-full size-px" />
                </span>
              </div>
              <dl className="hero-in mt-9 grid grid-cols-[1fr_auto] text-[0.9375rem] [--at:1.7s] [&>*]:flex [&>*]:h-13 [&>*]:items-center [&>*]:border-t [&>*]:border-line [&>dd]:justify-end [&>dt]:text-ink-soft">
                <dt>Order number</dt>
                <dd>PO-1001</dd>
                <dt>Delivery status</dt>
                <dd>
                  <span className="hero-ring relative rounded-control px-3 py-1.5 font-semibold [--at:2.15s]">
                    Delivered
                    <i data-strand="" className="absolute top-1/2 left-full size-px" />
                  </span>
                </dd>
                <dt>Expected delivery</dt>
                <dd>2026-12-14</dd>
                <dt>Items</dt>
                <dd>3</dd>
              </dl>
            </div>
          </div>

          <div className="flex flex-col bg-canvas text-[0.9375rem] leading-[1.45] [--step-room:2.75rem] [--trail-x:1.75rem]">
            <div className="relative z-30 mx-2 mt-2 rounded-card bg-record px-5 py-4 text-on-record">
              <i data-strand="" className="absolute top-0 left-[1.625rem] size-px" />
              <Badge className="float-right ml-3 border-on-record/45 bg-transparent text-on-record">
                5 steps
              </Badge>
              <p className="flex items-center gap-2.5 text-xl leading-tight font-semibold tracking-[-0.02em]">
                <span className="relative size-3 shrink-0 rounded-full bg-current" />
                Recording
              </p>
              <p className="mt-1 pl-5.5">{SITE}</p>
            </div>
            <div className="grow px-1.5">
              <p className="trail pt-3 pb-1.5 pl-(--step-room) font-mono text-[0.8125rem] text-ink-soft">
                On {SITE}
              </p>
              <ol>
                <Step number={1} verb="Open" object="/orders" />
                <Step
                  className="hero-step [--at:1.2s]"
                  number={2}
                  verb="Type in"
                  object="Order number"
                  value="PO-1001"
                />
                <Step
                  className="hero-step [--at:1.6s]"
                  number={3}
                  verb="Click"
                  object="Find order"
                  detail="button"
                />
                <Step className="hero-step [--at:1.75s]" number={4} verb="Open" object="/orders" />
                <Step
                  className="hero-step [--at:2.3s]"
                  number={5}
                  verb="Result"
                  object="Delivery status"
                  value="Delivered"
                  result
                  strand
                />
              </ol>
              <div className="trail mb-8 h-5">
                <TrailDot kind="live" className="top-full" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 border-t border-line bg-surface p-4 font-semibold">
              <span className="flex h-10 items-center justify-center gap-2 rounded-control border border-line">
                <Icon icon={PauseIcon} /> Pause
              </span>
              <span className="flex h-10 items-center justify-center gap-2 rounded-control bg-accent text-on-accent">
                <span className="size-3 rounded-[2px] bg-current" /> Stop
              </span>
            </div>
          </div>
        </div>
        <figcaption className="sr-only">
          A supplier’s order page. The order number PO-1001 is typed, Find order is pressed, and the
          delivery status Delivered is marked. Beside it, the recorder has written the same task as
          five steps.
        </figcaption>
      </figure>
      <Strands curves={handPath} className="hero-clock z-20" />
    </section>
  );
}
