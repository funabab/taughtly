import { Cancel01Icon, PlayIcon } from '@hugeicons/core-free-icons';
import { Icon } from '@taughtly/shared-ui';
import { type CSSProperties, useEffect, useRef } from 'react';
import { Scene } from './motion';
import { Title } from './parts';

/**
 * The features with a clip, newest first. Each has a short silent loop and a narrated cut with
 * captions, which opens in a dialog. To add one, put its files in public/clips (docs/clips makes
 * them all) and add an entry here.
 */
const FEATURES = [
  {
    clip: 'teach-by-describing',
    seconds: 40,
    title: 'Describe it, and Taughtly drafts the skill',
    text: 'Tell Rovo the task in a sentence, with one real example. Taughtly reads the page and saves a draft, which you test and publish like any recorded skill.',
    label:
      'a lookup is described in Rovo chat, Taughtly saves a draft, and its test passes in the Taughtly app',
  },
  {
    clip: 'proof-links',
    seconds: 43,
    title: 'Every answer comes with proof',
    text: 'Each answer links to a screenshot of the page it was read from. The comment added to a work item keeps the link, so anyone can check the source.',
    label:
      'Rovo answers about order PO-3003 with a proof link, the link opens a screenshot of the supplier page, and the comment in Jira keeps the link',
  },
];

type Feature = (typeof FEATURES)[number];

const length = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** A few features, each shown by a short silent clip that opens a narrated one. */
export function Latest() {
  return (
    <section id="more" aria-labelledby="more-title" className="wrap scroll-mt-10 pb-40 lg:pb-48">
      <Title id="more-title">More of what skills can do</Title>
      <div className="mt-14 grid gap-x-10 gap-y-16 lg:mt-20 lg:grid-cols-2 xl:gap-x-14">
        {FEATURES.map((feature, index) => (
          <Scene key={feature.clip}>
            <figure className="m-rise" style={{ '--at': `${index * 0.08}s` } as CSSProperties}>
              <Preview feature={feature} />
              <figcaption className="mt-6">
                <h3 className="text-lg font-semibold">{feature.title}</h3>
                <p className="mt-2 max-w-[44ch] text-ink-soft">{feature.text}</p>
              </figcaption>
            </figure>
          </Scene>
        ))}
      </div>
    </section>
  );
}

/** The silent loop as a button. Pressing it opens the narrated cut, with sound and controls. */
function Preview({ feature }: { feature: Feature }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const open = () => {
    dialog.current?.showModal();
    video.current?.play().catch(() => {});
  };
  const close = () => dialog.current?.close();
  // A click on the dimmed page around the dialog closes it, as Escape does.
  useEffect(() => {
    const element = dialog.current;
    const outside = (event: MouseEvent) => event.target === element && element?.close();
    element?.addEventListener('click', outside);
    return () => element?.removeEventListener('click', outside);
  }, []);
  return (
    <>
      <button
        type="button"
        onClick={open}
        aria-haspopup="dialog"
        aria-label={`Watch with sound: ${feature.title}, ${length(feature.seconds)}`}
        className="group lifted relative block w-full overflow-hidden rounded-card bg-sunken text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-focus"
      >
        <Loop name={feature.clip} />
        <span className="absolute bottom-4 left-4 flex h-10 items-center gap-2 rounded-full bg-[color-mix(in_srgb,var(--tl-raised)_92%,transparent)] pr-4 pl-3 text-[0.9375rem] font-semibold text-ink shadow-[0_6px_20px_-6px_var(--tl-shade),inset_0_0_0_1px_var(--tl-rim)] backdrop-blur-sm transition-[background-color,color,translate] duration-200 ease-snap group-hover:-translate-y-0.5 group-hover:bg-ink group-hover:text-on-ink">
          <Icon icon={PlayIcon} size={16} />
          Watch with sound
          <span className="font-normal tabular-nums opacity-70">{length(feature.seconds)}</span>
        </span>
      </button>
      <dialog
        ref={dialog}
        aria-label={feature.title}
        onClose={() => video.current?.pause()}
        className="clip-dialog m-auto w-[min(72rem,calc(100vw-2rem))] max-w-none overflow-visible rounded-card bg-surface p-2 text-ink shadow-[0_40px_120px_-20px_rgb(0_0_0/0.5)] backdrop:bg-[color-mix(in_srgb,var(--tl-sunken)_80%,transparent)] backdrop:backdrop-blur-md"
      >
        <div className="flex items-center justify-between gap-4 py-2 pr-1 pl-3">
          <p className="font-semibold">{feature.title}</p>
          <button
            type="button"
            onClick={close}
            aria-label="Close"
            className="pressable inline-flex size-9 items-center justify-center rounded-full text-ink-soft hover:bg-wash hover:text-ink"
          >
            <Icon icon={Cancel01Icon} size={18} />
          </button>
        </div>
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
      </dialog>
    </>
  );
}

/**
 * A silent loop that loads nothing until it is near the screen, plays while it can be seen and
 * pauses when it can't. With reduced motion it stays on its poster.
 */
function Loop({ name }: { name: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const watch = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) video.play().catch(() => {});
        else video.pause();
      },
      { threshold: 0.5 },
    );
    watch.observe(video);
    return () => watch.disconnect();
  }, []);
  return (
    <video
      ref={ref}
      aria-hidden="true"
      tabIndex={-1}
      className="pointer-events-none block aspect-video w-full"
      src={`/clips/${name}.mp4`}
      poster={`/clips/${name}.jpg`}
      width={1280}
      height={720}
      muted
      playsInline
      loop
      preload="none"
    />
  );
}
