import {
  ArrowLeft02Icon,
  ArrowRight02Icon,
  PackageIcon,
  Refresh01Icon,
  SquareLock02Icon,
  Tick02Icon,
} from '@hugeicons/core-free-icons';
import { Icon, Mark } from '@taughtly/shared-ui';
import { Scene } from './motion';
import { SITE } from './parts';

export function Recording() {
  return (
    <figure id="skill" className="wrap scroll-mt-6">
      <div
        aria-hidden="true"
        className="stage lifted illustration relative overflow-hidden rounded-card"
      >
        <Scene className="grid text-[0.9375rem] md:grid-cols-[1fr_38%] lg:grid-cols-[1fr_34%]">
          <Order />
          <Steps />
        </Scene>
      </div>
      <figcaption className="mx-auto mt-7 max-w-[56ch] text-center text-pretty text-ink-soft">
        On this practice site, you look up PO-1001 and mark “Delivered.” Taughtly saves the steps as
        a draft skill that accepts any order number.
      </figcaption>
    </figure>
  );
}

function Order() {
  return (
    <div className="min-w-0 bg-raised">
      <div className="flex h-14 items-center gap-3 border-b border-line bg-canvas px-4 text-ink-soft sm:px-6">
        <span className="mr-4 flex gap-1.5 max-[23rem]:hidden">
          {[1, 2, 3].map((dot) => (
            <i key={dot} className="size-2.5 rounded-full bg-ink/20" />
          ))}
        </span>
        <Icon icon={ArrowLeft02Icon} size={16} className="max-sm:hidden" />
        <Icon icon={ArrowRight02Icon} size={16} className="opacity-50 max-sm:hidden" />
        <span className="mx-auto flex h-7 min-w-0 grow items-center justify-center gap-2 rounded-control bg-raised px-2 text-xs sm:mx-4">
          <Icon icon={SquareLock02Icon} size={12} />
          <span className="truncate">{SITE}/orders</span>
        </span>
        <Icon icon={Refresh01Icon} size={15} className="max-sm:hidden" />
      </div>
      <div className="mx-auto max-w-[40rem] px-5 py-7 sm:p-10 lg:py-12">
        <div className="flex items-center gap-2 font-semibold">
          <Icon icon={PackageIcon} size={22} /> Northwind Supply
          <span className="ml-auto text-sm font-normal text-ink-soft">Practice site</span>
        </div>
        <p className="mt-8 text-sm text-ink-soft">Order number</p>
        <div className="mt-2 flex gap-2">
          <span className="flex h-11 grow items-center rounded-control border border-line px-3">
            <span className="m-type [--at:0.35s]">PO-1001</span>
          </span>
          <span className="m-press flex items-center rounded-control bg-ink px-4 font-semibold text-on-ink [--at:1s]">
            Find order
          </span>
        </div>
        <dl className="m-rise mt-7 grid grid-cols-[1fr_auto] items-center gap-y-5 border-t border-line pt-5 [--at:1.35s] sm:grid-cols-[1fr_1fr] [&>dd]:font-semibold [&>dt]:text-ink-soft">
          <dt>Order number</dt>
          <dd>PO-1001</dd>
          <dt>Delivery status</dt>
          <dd>
            <span className="relative -mx-2 rounded-chip px-2 py-1">
              Delivered
              <span className="m-fade absolute inset-0 rounded-[inherit] bg-ink/5 ring-2 ring-ink [--at:2s]">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 22 26"
                  className="absolute -right-2 -bottom-3 w-5 fill-ink stroke-raised drop-shadow-sm"
                >
                  <path
                    d="M2 2v18.5l4.9-4.6 3.2 7.4 3.7-1.6-3.2-7.3h6.7Z"
                    strokeWidth="1.8"
                    strokeLinejoin="round"
                  />
                </svg>
              </span>
            </span>
          </dd>
          <dt>Expected delivery</dt>
          <dd>2026-12-14</dd>
          <dt>Items</dt>
          <dd>3</dd>
        </dl>
      </div>
    </div>
  );
}

const STEPS = [
  'Open /orders',
  'Type PO-1001 in Order number',
  'Click Find order',
  'Open /orders',
  'Mark Delivery status',
];

function Steps() {
  return (
    <div className="border-line bg-surface max-md:border-t md:border-l">
      <div className="flex h-14 items-center gap-2.5 border-b border-line px-5 font-semibold sm:px-6">
        <Mark className="size-6" /> Taughtly Recorder
      </div>
      <div className="p-5 sm:p-6">
        <div className="flex items-center gap-2 rounded-control bg-record px-4 py-3 font-semibold text-on-record">
          <span className="size-2.5 rounded-full bg-current" /> Recording
          <span className="m-fade ml-auto text-sm font-normal [--at:2.2s]">5 steps</span>
        </div>
        <ol className="mx-2 mt-7">
          {STEPS.map((step, index) => (
            <li
              key={index}
              style={{ '--at': `${index * 0.55}s` } as React.CSSProperties}
              className="m-rise relative pl-6 pb-5 before:absolute before:top-3 before:bottom-0 before:left-1 before:h-full before:w-px before:bg-line last:pb-0 last:before:hidden"
            >
              <span className="absolute top-2 left-0 size-2 rounded-full bg-ink" />
              {step}
            </li>
          ))}
        </ol>
        <p className="m-rise mt-6 flex items-center gap-2 border-t border-line pt-4 text-ink-soft [--at:2.5s]">
          <Icon icon={Tick02Icon} size={18} /> Result marked{' '}
          <strong className="ml-auto text-ink">Delivered</strong>
        </p>
      </div>
    </div>
  );
}
