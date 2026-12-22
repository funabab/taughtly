import { CheckmarkCircle02Icon, Link01Icon, Tick02Icon } from '@hugeicons/core-free-icons';
import { cn, Icon, Mark } from '@taughtly/shared-ui';
import { useEffect, useRef, useState } from 'react';
import { Scene } from './motion';
import { SITE, Title } from './parts';

const STATUSES = ['Delivered', 'In transit', 'Delayed'] as const;
const FOUND = 'In transit';

export function KnownAnswer() {
  const [expected, setExpected] = useState<string>(FOUND);
  const choices = useRef<HTMLFieldSetElement>(null);
  // A visitor can select an answer before React attaches the change handler.
  useEffect(() => {
    const selected = choices.current?.querySelector<HTMLInputElement>('input:checked');
    if (selected) setExpected(selected.value);
  }, []);
  const passed = expected === FOUND;
  return (
    <section
      id="test"
      aria-labelledby="test-title"
      className="wrap my-24 grid scroll-mt-12 items-center gap-10 lg:my-36 lg:grid-cols-[1fr_1.2fr] lg:gap-20"
    >
      <div>
        <Title id="test-title">Test it on another order.</Title>
        <p className="mt-5 max-w-[43ch] text-lg text-ink-soft">
          Check the status of a second order yourself. Taughtly runs the same steps in a cloud
          browser. You can only publish the skill if the answers match.
        </p>
        <p className="mt-4 text-lg">Try changing the expected status for PO-2002.</p>
      </div>
      <div className="rounded-card bg-canvas p-5 sm:p-8 dark:bg-surface">
        <div className="flex items-center justify-between gap-3 border-b border-line pb-5">
          <h3 className="text-lg tracking-tight">Supplier order status</h3>
          <span className="font-mono text-sm text-ink-soft">PO-2002</span>
        </div>
        <fieldset ref={choices} className="mt-6">
          <legend className="text-[0.9375rem] text-ink-soft">Expected status</legend>
          <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1">
            {STATUSES.map((status) => (
              <label key={status} className="flex min-h-10 cursor-pointer items-center gap-2.5">
                <input
                  type="radio"
                  name="expected"
                  value={status}
                  checked={status === expected}
                  onChange={() => setExpected(status)}
                  className="size-4 accent-ink"
                />
                {status}
              </label>
            ))}
          </div>
        </fieldset>
        <p className="mt-5 flex flex-wrap items-center justify-between gap-x-4 border-b border-line pb-5">
          <span className="text-[0.9375rem] text-ink-soft">Status on the website</span>
          <strong>{FOUND}</strong>
        </p>
        <div role="status" className="mt-5">
          <div className="flex flex-wrap items-center justify-between gap-x-5">
            <strong className="inline-flex items-center gap-2">
              <span
                className={cn(
                  'grid size-5 place-items-center bg-ink text-on-ink',
                  passed ? 'rounded-full' : 'rounded-chip',
                )}
              >
                {passed ? <Icon icon={Tick02Icon} size={14} /> : '!'}
              </span>
              {passed ? 'Test passed' : 'Test failed'}
            </strong>
            <span>{passed ? 'Ready to publish' : 'Can’t be published'}</span>
          </div>
          <p className="mt-2 text-[0.9375rem] text-ink-soft">
            {passed
              ? 'The website showed exactly what you expected.'
              : `Delivery status: expected “${expected}”, but found “${FOUND}”.`}
          </p>
        </div>
      </div>
    </section>
  );
}

export function Ask() {
  return (
    <section
      id="ask"
      aria-labelledby="ask-title"
      className="wrap grid scroll-mt-10 items-center gap-10 lg:grid-cols-[1.2fr_1fr] lg:gap-20"
    >
      <div className="lg:col-start-2">
        <Title id="ask-title">Now anyone on your team can ask.</Title>
        <p className="mt-5 max-w-[43ch] text-lg text-ink-soft">
          Once you publish, a teammate can ask Rovo about a new order. After they approve the
          lookup, Taughtly returns the status with a link to the page it read.
        </p>
        <p className="mt-4 max-w-[43ch] text-lg text-ink-soft">
          Ask Rovo to add the result to a Jira work item and the source goes with it.
        </p>
      </div>
      <Scene className="lifted rounded-card p-5 sm:p-8 lg:col-start-1 lg:row-start-1">
        <p className="flex items-center gap-2.5 font-semibold">
          <Mark className="size-6" /> Taughtly{' '}
          <span className="font-normal text-ink-soft">in Rovo</span>
        </p>
        <p className="m-rise mt-8 ml-auto w-fit rounded-card rounded-br-chip bg-ink px-4 py-2.5 text-on-ink">
          What’s the status of order PO-3003?
        </p>
        <p className="m-rise mt-7 flex items-center gap-2 text-[0.9375rem] text-ink-soft [--at:0.45s]">
          <Icon icon={CheckmarkCircle02Icon} size={17} /> You approved the lookup
        </p>
        <div className="m-rise mt-4 [--at:0.9s]">
          <p>Delivery status for PO-3003</p>
          <p className="title mt-1 text-4xl">Delayed</p>
          <p className="mt-5 flex items-start gap-2 border-t border-line pt-4 font-mono text-[0.8125rem] text-ink-soft">
            <Icon icon={Link01Icon} size={16} className="mt-0.5 shrink-0" />
            <span className="wrap-anywhere">{SITE}/orders</span>
          </p>
        </div>
      </Scene>
    </section>
  );
}
