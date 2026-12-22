import { type CSSProperties, useEffect, useRef } from 'react';
import { Scene } from './motion';
import { Title } from './parts';

/**
 * Features built after the launch video, newest first, each with a short silent clip filmed on the
 * demo Jira site. To add one, put its clip and poster in public/clips (docs/clips makes both) and
 * add an entry here.
 */
const FEATURES = [
  {
    clip: 'teach-by-describing',
    title: 'Teach a skill by describing it',
    text: 'Describe a lookup in Rovo chat with one real example, and Taughtly saves a draft that you test and publish as usual.',
    limits:
      'Tested on one simple practice page so far. Read-only, and it needs one real example value.',
    label:
      'Clip: a lookup is described in Rovo chat, Taughtly saves a draft, and its test passes in the Taughtly app.',
  },
  {
    clip: 'proof-links',
    title: 'Proof with every answer',
    text: 'An answer in Rovo, and the note it adds to a work item, link to a picture of the page the result was read from.',
    limits: 'Links expire after 7 days.',
    label:
      'Clip: Rovo answers about order PO-3003 with a proof link, the link opens a picture of the supplier page, and the note in Jira keeps the link.',
  },
];

/** What is new since the launch video. Quiet on purpose: two clips and a few lines. */
export function Latest() {
  return (
    <section id="new" aria-labelledby="new-title" className="wrap scroll-mt-10 pb-40 lg:pb-48">
      <Title id="new-title">New since the video</Title>
      <p className="mt-6 max-w-[46ch] text-lg text-ink-soft">
        Built after the launch video and filmed on our demo Jira site. The orders are made up.
      </p>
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
                <p className="mt-3 max-w-[44ch] text-[0.9375rem] text-ink-faint">
                  {feature.limits}
                </p>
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
