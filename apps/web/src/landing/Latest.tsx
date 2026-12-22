import { Cancel01Icon, PlayCircleIcon, PlayIcon } from '@hugeicons/core-free-icons';
import { Icon } from '@taughtly/shared-ui';
import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import { Title } from './parts';

const DEMO_ID = 'lYODDmthUOw';

/** The narrated cuts share one player design and English captions. */
const FEATURES = [
  {
    clip: 'schedules',
    seconds: 35,
    title: 'Checks that run on a schedule',
    text: 'Post the latest status to a work item every weekday.',
    label:
      'a schedule is set up for order PO-3003 on work item PROC-126 every weekday at 08:00, and a comment from a scheduled run is shown on PROC-126',
  },
  {
    clip: 'versions',
    seconds: 39,
    title: 'Roll back a skill',
    text: 'Compare two versions of a skill and restore the earlier one.',
    label:
      'a skill is edited, tested and published as v2, the two versions are compared, and v1 is made current again',
  },
  {
    clip: 'lists',
    seconds: 35,
    title: 'Ask for a list, and get a table',
    text: 'Find all the delayed orders in a single lookup.',
    label:
      'Rovo is asked which supplier orders are delayed, the run is approved, and the answer is a table of four delayed orders with its source and a proof link',
  },
  {
    clip: 'teach-by-describing',
    seconds: 40,
    title: 'Teach a skill in chat',
    text: 'Give Rovo one example and test the draft it creates.',
    label:
      'a lookup is described in Rovo chat, Taughtly saves a draft, and its test passes in the Taughtly app',
  },
  {
    clip: 'proof-links',
    seconds: 43,
    title: 'Every answer comes with proof',
    text: 'Open a screenshot of the supplier page from a Jira comment.',
    label:
      'Rovo answers about order PO-3003 with a proof link, the link opens a screenshot of the supplier page, and the comment in Jira keeps the link',
  },
];

type Feature = (typeof FEATURES)[number];

const length = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

export function Demo() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [playing, setPlaying] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        className="pressable flex min-h-11 items-center gap-2 text-[0.9375rem] font-semibold hover:text-ink-soft sm:text-base"
        onClick={() => {
          setPlaying(true);
          dialog.current?.showModal();
        }}
      >
        <Icon icon={PlayCircleIcon} size={21} /> Watch demo
      </button>
      <Player
        dialog={dialog}
        title="Taughtly demo"
        onClose={() => setPlaying(false)}
        fallback={
          <a
            className="link ml-auto text-sm"
            href={`https://youtu.be/${DEMO_ID}`}
            target="_blank"
            rel="noopener"
          >
            Open on YouTube
          </a>
        }
      >
        {playing && (
          <iframe
            title="Taughtly demo on YouTube"
            className="block aspect-video min-h-[200px] w-full rounded-control bg-sunken"
            src={`https://www.youtube-nocookie.com/embed/${DEMO_ID}?autoplay=1&playsinline=1`}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            referrerPolicy="strict-origin-when-cross-origin"
            allowFullScreen
          />
        )}
      </Player>
    </>
  );
}

export function Latest() {
  return (
    <section
      id="more"
      aria-labelledby="more-title"
      className="wrap my-24 grid scroll-mt-12 items-start gap-10 lg:my-36 lg:grid-cols-[1fr_1.6fr] lg:gap-16"
    >
      <div>
        <Title id="more-title">More of what skills can do</Title>
        <p className="mt-5 max-w-[36ch] text-lg text-ink-soft">
          Watch Taughtly work with practice orders in Jira. Each video includes narration and
          captions.
        </p>
      </div>
      <ul className="divide-y divide-line border-y border-line">
        {FEATURES.map((feature) => (
          <li key={feature.clip}>
            <Preview feature={feature} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Preview({ feature }: { feature: Feature }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const preview = useRef<HTMLVideoElement>(null);
  const start = () => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    preview.current?.play().catch(() => {});
  };
  const stop = () => {
    // Restore the poster. With preload="none" this also cancels a pending play.
    preview.current?.load();
  };
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={`Watch with sound: ${feature.title}, ${length(feature.seconds)}`}
        onPointerEnter={(event) => {
          if (event.pointerType === 'mouse') start();
        }}
        onPointerLeave={stop}
        onFocus={(event) => {
          if (event.currentTarget.matches(':focus-visible')) start();
        }}
        onBlur={stop}
        onClick={() => {
          stop();
          dialog.current?.showModal();
          video.current?.play().catch(() => {});
        }}
        className="group flex w-full items-center gap-4 py-5 text-left sm:gap-6"
      >
        <span aria-hidden="true" className="clip-thumbnail">
          <video
            ref={preview}
            className="block size-full"
            src={`/clips/${feature.clip}-preview.mp4`}
            poster={`/clips/${feature.clip}.jpg`}
            muted
            playsInline
            preload="none"
            onEnded={stop}
          />
          <span className="clip-play">
            <Icon icon={PlayIcon} size={16} className="fill-current" />
          </span>
        </span>
        <span className="grow">
          <strong className="block leading-snug underline-offset-4 group-hover:underline group-focus-visible:underline sm:text-lg">
            {feature.title}
          </strong>
          <span className="mt-1 block text-[0.9375rem] leading-snug text-ink-soft max-sm:hidden">
            {feature.text}
          </span>
          <span className="mt-1.5 block text-sm tabular-nums text-ink-soft">
            {length(feature.seconds)}
          </span>
        </span>
      </button>
      <Player
        dialog={dialog}
        title={feature.title}
        onClose={() => {
          video.current?.pause();
          stop();
        }}
      >
        <video
          ref={video}
          className="block aspect-video w-full rounded-control bg-sunken"
          src={`/clips/${feature.clip}-narrated.mp4`}
          poster={`/clips/${feature.clip}-narrated.jpg`}
          aria-label={`Narrated screen recording: ${feature.label}.`}
          width={1280}
          height={720}
          controls
          playsInline
          preload="none"
        >
          <track kind="captions" src={`/clips/${feature.clip}.vtt`} srcLang="en" label="English" />
        </video>
      </Player>
    </>
  );
}

function Player({
  dialog,
  title,
  onClose,
  children,
  fallback,
}: {
  dialog: RefObject<HTMLDialogElement | null>;
  title: string;
  onClose: () => void;
  children: ReactNode;
  fallback?: ReactNode;
}) {
  const close = () => dialog.current?.close();
  // A click on the dimmed page around the dialog closes it, as Escape does.
  useEffect(() => {
    const element = dialog.current;
    const outside = (event: MouseEvent) => event.target === element && element?.close();
    element?.addEventListener('click', outside);
    return () => element?.removeEventListener('click', outside);
  }, [dialog]);
  return (
    <dialog
      ref={dialog}
      aria-label={title}
      onClose={onClose}
      className="clip-dialog m-auto w-[min(72rem,calc(100vw-2rem),calc((100dvh-6rem)*16/9))] max-w-none overflow-auto rounded-card bg-surface p-2 text-ink shadow-[0_40px_120px_-20px_rgb(0_0_0/0.5)] backdrop:bg-[color-mix(in_srgb,var(--tl-sunken)_80%,transparent)] backdrop:backdrop-blur-md"
    >
      <div className="flex items-center justify-between gap-2 py-2 pr-1 pl-3">
        <p className="font-semibold">{title}</p>
        {fallback}
        <button
          type="button"
          onClick={close}
          aria-label="Close"
          className="pressable inline-flex size-9 shrink-0 items-center justify-center rounded-full text-ink-soft hover:bg-wash hover:text-ink"
        >
          <Icon icon={Cancel01Icon} size={18} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
