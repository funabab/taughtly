import { ChromeIcon } from '@hugeicons/core-free-icons';
import { Icon } from '@taughtly/shared-ui';
import { Demo } from './Latest';

export function Hero() {
  return (
    <section aria-labelledby="promise" className="wrap">
      <div className="relative isolate grid items-center pt-14 pb-8 md:grid-cols-2 md:py-20 xl:py-24">
        <div>
          <h1
            id="promise"
            className="font-display text-[clamp(2.75rem,15.5vw,5rem)] leading-[0.99] font-medium tracking-[-0.052em] md:text-[clamp(3.5rem,6.9vw,6.25rem)]"
          >
            Teach Rovo <br />
            by example.
          </h1>
          <p className="mt-7 max-w-[29rem] text-lg leading-[1.5] text-pretty text-ink-soft lg:text-xl">
            Record a browser task once. Taughtly turns your steps into a tested skill your team can
            ask Rovo to run in Jira.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-2 sm:gap-x-7">
            <a
              href="#install"
              className="button-main max-sm:min-h-11 max-sm:px-3 max-sm:text-[0.9375rem]"
            >
              <Icon icon={ChromeIcon} size={20} className="max-[22rem]:hidden" /> Install recorder
            </a>
            <Demo />
          </div>
        </div>
        <CursorTrail />
      </div>
    </section>
  );
}

/** Successive positions of a mouse on its way to the recording dot. */
const COPIES = 45;

function CursorTrail() {
  return (
    <div className="cursor-trail">
      <svg aria-hidden="true" viewBox="0 0 640 460" className="w-full overflow-visible">
        <defs>
          <path
            id="pointer"
            d="M0 12 Q-2 -5 13 3 L185 92 Q201 101 184 106 L111 128 L154 207 Q158 214 150 218 L120 234 Q113 238 109 230 L67 151 L8 204 Q0 211 0 199Z"
          />
        </defs>
        {Array.from({ length: COPIES + 1 }, (_, index) => {
          const t = (COPIES - index) / COPIES;
          const x = 106 + 501 * t;
          const y = 83 + 118 * Math.sin(t * 6.45) + 78 * t;
          return (
            <use
              key={index}
              href="#pointer"
              transform={`translate(${x} ${y}) rotate(${-9 + 30 * Math.sin(t * 4.8)}) scale(${1 - 0.78 * t})`}
              fill={t === 0 ? 'var(--tl-ink)' : 'var(--tl-page)'}
              stroke="currentColor"
              strokeWidth={t === 0 ? 1 : 1.6}
              strokeOpacity={1 - t}
            />
          );
        })}
        <g transform="translate(82 60)" fill="currentColor">
          <circle r="9" />
          <circle r="24" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <circle r="43" fill="none" stroke="currentColor" opacity=".28" />
        </g>
      </svg>
    </div>
  );
}
