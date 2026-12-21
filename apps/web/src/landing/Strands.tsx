import { cn } from '@taughtly/shared-ui';
import { useEffect, useRef } from 'react';

export interface Point {
  x: number;
  y: number;
}

/** A curve between two points. `loose` is how far, in pixels, the strands spread on the way. */
export interface Curve {
  from: Point;
  /** Bézier handles: where the curve heads as it leaves and arrives. */
  out: Point;
  in: Point;
  to: Point;
  loose: number;
  /** Seconds the drawing takes, then rests. */
  draw: number;
  rest?: number;
  /** The strands stay apart at the end instead of closing on the next point. */
  open?: boolean;
}

const SAMPLES = 72;
const SHADES = 14;

interface Sample extends Point {
  /** Across the curve. */
  nx: number;
  ny: number;
  spread: number;
  /** Distance along the whole drawing, so the bundle turns evenly. */
  along: number;
}

function sample(curves: Curve[]): Sample[] {
  const samples: Sample[] = [];
  let along = 0;
  for (const curve of curves) {
    for (let step = 0; step <= SAMPLES; step++) {
      const t = step / SAMPLES;
      const at = (axis: 'x' | 'y') =>
        (1 - t) ** 3 * curve.from[axis] +
        3 * (1 - t) ** 2 * t * curve.out[axis] +
        3 * (1 - t) * t ** 2 * curve.in[axis] +
        t ** 3 * curve.to[axis];
      const slope = (axis: 'x' | 'y') =>
        3 * (1 - t) ** 2 * (curve.out[axis] - curve.from[axis]) +
        6 * (1 - t) * t * (curve.in[axis] - curve.out[axis]) +
        3 * t ** 2 * (curve.to[axis] - curve.in[axis]);
      const [x, y, dx, dy] = [at('x'), at('y'), slope('x'), slope('y')];
      const length = Math.hypot(dx, dy) || 1;
      const last = samples.at(-1);
      if (last) along += Math.hypot(x - last.x, y - last.y);
      samples.push({
        x,
        y,
        nx: -dy / length,
        ny: dx / length,
        spread: curve.loose * (curve.open ? t ** 1.6 : Math.sin(Math.PI * t) ** 1.25),
        along,
      });
    }
  }
  return samples;
}

/** Draws the bundle up to `end` samples. Strands turned away from the viewer are fainter. */
function draw(
  context: CanvasRenderingContext2D,
  samples: Sample[],
  end: number,
  strands: number,
  colour: string,
) {
  const shades = Array.from({ length: SHADES }, () => new Path2D());
  for (let strand = 0; strand < strands; strand++) {
    const side = (strand / (strands - 1)) * 2 - 1;
    const wander = Math.sin(strand * 12.9898) * 0.5;
    let [px, py, shade] = [0, 0, -1];
    for (let index = 0; index < end; index++) {
      const { x, y, nx, ny, spread, along } = samples[index] as Sample;
      const turn = along / 330 + side * 0.55;
      const off = spread * (side * Math.cos(turn) + wander * 0.3 * Math.sin(along / 140 + strand));
      const qx = x + nx * off;
      const qy = y + ny * off;
      // The first sample of a curve starts a new line, so a curve may begin somewhere else.
      if (index % (SAMPLES + 1) > 0) {
        const facing = (1 + side * Math.sin(turn)) / 2;
        // A tight bundle is many strands on one spot, so each one there can be faint.
        const next = Math.min(SHADES - 1, Math.floor(facing ** 1.8 * SHADES));
        const path = shades[next] as Path2D;
        if (next !== shade) path.moveTo(px, py);
        path.lineTo(qx, qy);
        shade = next;
      } else {
        shade = -1;
      }
      [px, py] = [qx, qy];
    }
  }
  context.strokeStyle = colour;
  context.lineWidth = 0.8;
  shades.forEach((path, index) => {
    context.globalAlpha = 0.06 + 0.8 * ((index + 0.5) / SHADES);
    context.stroke(path);
  });
  context.globalAlpha = 1;
}

/**
 * A person's loose movement, drawn as a bundle of strands that closes on each step. It is
 * decoration, so it draws after the page is readable and leaves no gap without JavaScript.
 *
 * Its points are the elements marked `data-strand` in the same section, in order.
 */
export function Strands({
  curves,
  strands = 84,
  className,
}: {
  curves: (points: Point[], box: { width: number; height: number }) => Curve[];
  strands?: number;
  className?: string;
}) {
  const lines = useRef<HTMLCanvasElement>(null);
  const light = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = lines.current;
    const glow = light.current;
    const parent = canvas?.closest('section');
    const context = canvas?.getContext('2d');
    const glowContext = glow?.getContext('2d');
    if (!canvas || !glow || !parent || !context || !glowContext) return;

    const still = matchMedia('(prefers-reduced-motion: reduce)');
    const dark = matchMedia('(prefers-color-scheme: dark)');
    let list: Curve[] = [];
    let samples: Sample[] = [];
    let frame = 0;
    let started = 0;
    let seen = false;

    /** How many samples are drawn after so many seconds. */
    const reached = (seconds: number) => {
      let left = seconds;
      let count = 0;
      for (const { draw: time, rest = 0 } of list) {
        if (left < time) {
          const part = left / time;
          const eased = part < 0.5 ? 2 * part ** 2 : 1 - (2 - 2 * part) ** 2 / 2;
          return Math.ceil(count + eased * SAMPLES);
        }
        count += SAMPLES + 1;
        left -= time + rest;
        if (left < 0) return count;
      }
      return samples.length;
    };

    const paint = () => {
      frame = 0;
      const end = still.matches ? samples.length : reached((performance.now() - started) / 1000);
      context.clearRect(0, 0, parent.offsetWidth, parent.offsetHeight);
      draw(context, samples, end, strands, getComputedStyle(canvas).color);
      glowContext.clearRect(0, 0, glow.width, glow.height);
      glowContext.drawImage(canvas, 0, 0, glow.width, glow.height);
      if (end < samples.length) frame = requestAnimationFrame(paint);
    };

    const measure = () => {
      const box = parent.getBoundingClientRect();
      const { offsetWidth: width, offsetHeight: height } = parent;
      const points = [...parent.querySelectorAll('[data-strand]')].map((element) => {
        const at = element.getBoundingClientRect();
        return { x: at.x - box.x + at.width / 2, y: at.y - box.y + at.height / 2 };
      });
      const scale = Math.min(devicePixelRatio, 2);
      canvas.width = width * scale;
      canvas.height = height * scale;
      glow.width = width / 6;
      glow.height = height / 6;
      glowContext.imageSmoothingQuality = 'high';
      context.setTransform(scale, 0, 0, scale, 0, 0);
      list = curves(points, { width, height });
      samples = sample(list);
      if (seen && !frame) paint();
    };

    const sizes = new ResizeObserver(measure);
    sizes.observe(parent);
    const view = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting || seen) return;
        view.disconnect();
        // Wait for the fonts, because the points move with the text.
        void document.fonts.ready.then(() => {
          seen = true;
          // The hero's own animations started when the page appeared. Join them where they are.
          const clock = canvas.getAnimations()[0]?.currentTime;
          started = performance.now() - (typeof clock === 'number' ? clock : 0);
          measure();
        });
      },
      { threshold: 0.15 },
    );
    view.observe(parent);
    dark.addEventListener('change', paint);
    return () => {
      sizes.disconnect();
      view.disconnect();
      dark.removeEventListener('change', paint);
      cancelAnimationFrame(frame);
    };
  }, [curves, strands]);

  return (
    <div aria-hidden="true" className="contents">
      <canvas ref={light} className="strand-light pointer-events-none absolute inset-0 size-full" />
      <canvas
        ref={lines}
        className={cn('pointer-events-none absolute inset-0 size-full text-ink', className)}
      />
    </div>
  );
}
