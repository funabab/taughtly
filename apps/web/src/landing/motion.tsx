import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Plays the `m-` animations inside an element once, when it is scrolled into view.
 *
 * Everything rests in its finished state. Only when a scene is about to come up from below is it
 * wound back (`data-scene="ready"`), and it plays (`"play"`) once enough of it can be seen. So
 * screenshots, links into the page and pages without scripts always show the finished picture.
 */
export function useScene<T extends HTMLElement>(ref: RefObject<T | null>, only?: string) {
  useEffect(() => {
    const element = ref.current;
    if (!element || still() || (only && !matchMedia(only).matches)) return;
    const near = new IntersectionObserver(
      ([entry]) => {
        if (!entry || element.dataset.scene === 'play') return;
        const below = entry.boundingClientRect.top > innerHeight;
        if (entry.isIntersecting && below) element.dataset.scene = 'ready';
        else if (!entry.isIntersecting) delete element.dataset.scene;
      },
      { rootMargin: '0px 0px 20% 0px' },
    );
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting || element.dataset.scene !== 'ready') return;
        element.dataset.scene = 'play';
        near.disconnect();
        seen.disconnect();
      },
      { rootMargin: '0px 0px -30% 0px' },
    );
    near.observe(element);
    seen.observe(element);
    return () => {
      near.disconnect();
      seen.disconnect();
      delete element.dataset.scene;
    };
  }, [ref, only]);
}

/** A block whose `m-` animations play when it comes into view. */
export function Scene({
  only,
  className,
  children,
}: {
  only?: string;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useScene(ref, only);
  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}

/** Light on a card that follows a mouse over it. The card needs `relative`. */
export function Shine() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const shine = ref.current;
    const card = shine?.parentElement;
    if (!shine || !card || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    const follow = (event: PointerEvent) => {
      const box = card.getBoundingClientRect();
      const at = `translate(${event.clientX - box.x}px, ${event.clientY - box.y}px)`;
      for (const light of shine.querySelectorAll('i')) light.style.transform = at;
    };
    card.addEventListener('pointermove', follow, { passive: true });
    return () => card.removeEventListener('pointermove', follow);
  }, []);
  return (
    <span ref={ref} aria-hidden="true" className="shine">
      <span>
        <i />
      </span>
      <span>
        <i />
      </span>
    </span>
  );
}

/** Copies a value and says so on the button itself. */
export function useCopy(value: string) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = () =>
    navigator.clipboard.writeText(value).then(
      () => setCopied(true),
      () => {},
    );
  return { copied, copy };
}

/** False on the server and for people who asked for less motion. */
export function useMotionAllowed() {
  const [allowed, setAllowed] = useState(false);
  useEffect(() => setAllowed(!still()), []);
  return allowed;
}
