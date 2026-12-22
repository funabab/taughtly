import { type CSSProperties, useEffect, useRef } from 'react';
import { Scene } from './motion';
import { Title } from './parts';

/**
 * The features with a clip, newest first. To add one, put its clip and poster in public/clips
 * (docs/clips makes both) and add an entry here.
 */
const FEATURES = [
  {
    clip: 'teach-by-describing',
    title: 'Describe it, and Taughtly drafts the skill',
    text: 'Tell Rovo the task in a sentence, with one real example. Taughtly reads the page and saves a draft, which you test and publish like any recorded skill.',
    label:
      'Screen recording: a lookup is described in Rovo chat, Taughtly saves a draft, and its test passes in the Taughtly app.',
  },
  {
    clip: 'proof-links',
    title: 'Every answer comes with proof',
    text: 'Each answer links to a screenshot of the page it was read from. The comment added to a work item keeps the link, so anyone can check the source.',
    label:
      'Screen recording: Rovo answers about order PO-3003 with a proof link, the link opens a screenshot of the supplier page, and the comment in Jira keeps the link.',
  },
];

/** A few features, each shown by a short silent clip. */
export function Latest() {
  return (
    <section id="more" aria-labelledby="more-title" className="wrap scroll-mt-10 pb-40 lg:pb-48">
      <Title id="more-title">More of what skills can do</Title>
      <div className="mt-14 grid gap-x-10 gap-y-16 lg:mt-20 lg:grid-cols-2 xl:gap-x-14">
        {FEATURES.map((feature, index) => (
          <Scene key={feature.clip}>
            <figure className="m-rise" style={{ '--at': `${index * 0.08}s` } as CSSProperties}>
              <div className="lifted overflow-hidden rounded-card bg-sunken">
                <Clip name={feature.clip} label={feature.label} />
              </div>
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

/**
 * A silent clip that loads nothing until it is near the screen, plays while it can be seen and
 * pauses when it can't. With reduced motion it waits for the person to press play.
 */
function Clip({ name, label }: { name: string; label: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      video.controls = true;
      return;
    }
    const watch = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) video.play().catch(() => (video.controls = true));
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
      className="block aspect-video w-full"
      src={`/clips/${name}.mp4`}
      poster={`/clips/${name}.jpg`}
      aria-label={label}
      width={1280}
      height={720}
      muted
      playsInline
      loop
      preload="none"
    />
  );
}
