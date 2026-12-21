import { useEffect, useRef } from 'react';

export interface Point {
  x: number;
  y: number;
}

/** A curve for the strands to follow. */
export interface Curve {
  from: Point;
  /** Bézier handles: where the curve heads as it leaves and arrives. */
  out: Point;
  in: Point;
  to: Point;
  /** How far, in pixels, the strands spread on the way. */
  loose: number;
}

const SAMPLES = 140;
const SHADES = 24;
const STRANDS = 44;

/** Strands turned away from the viewer are fainter, and all of them fade at both ends. */
function draw(context: CanvasRenderingContext2D, curve: Curve) {
  const shades = Array.from({ length: SHADES }, () => new Path2D());
  for (let strand = 0; strand < STRANDS; strand++) {
    const side = (strand / (STRANDS - 1)) * 2 - 1;
    const wander = Math.sin(strand * 12.9898) * 0.15;
    let [px, py, shade] = [0, 0, -1];
    for (let step = 0; step <= SAMPLES; step++) {
      const t = step / SAMPLES;
      const u = 1 - t;
      const at = (axis: 'x' | 'y') =>
        u ** 3 * curve.from[axis] +
        3 * u ** 2 * t * curve.out[axis] +
        3 * u * t ** 2 * curve.in[axis] +
        t ** 3 * curve.to[axis];
      const slope = (axis: 'x' | 'y') =>
        u ** 2 * (curve.out[axis] - curve.from[axis]) +
        2 * u * t * (curve.in[axis] - curve.out[axis]) +
        t ** 2 * (curve.to[axis] - curve.in[axis]);
      const [dx, dy] = [slope('x'), slope('y')];
      const length = Math.hypot(dx, dy) || 1;
      const turn = t * 4 + side * 0.55;
      const spread = curve.loose * (0.2 + 0.8 * Math.sin(Math.PI * t));
      const off = spread * (side * Math.cos(turn) + wander * Math.sin(t * 9 + strand));
      const qx = at('x') - (dy / length) * off;
      const qy = at('y') + (dx / length) * off;
      const fade = Math.min(1, t / 0.35, u / 0.25);
      const facing = (1 + side * Math.sin(turn)) / 2;
      const next = Math.min(SHADES - 1, Math.floor((0.25 + 0.75 * facing) * fade * SHADES));
      if (step > 0) {
        const path = shades[next] as Path2D;
        if (next !== shade) path.moveTo(px, py);
        path.lineTo(qx, qy);
        shade = next;
      }
      [px, py] = [qx, qy];
    }
  }
  context.lineWidth = 0.75;
  shades.forEach((path, index) => {
    context.globalAlpha = index / (SHADES - 1);
    context.stroke(path);
  });
}

/**
 * A person's loose movement, as a faint bundle of lines behind a section. Background only: what
 * stands in front must be opaque, and the curve must keep clear of text.
 *
 * `curve` gets the middle of each element marked `data-strand` in the same section, in order.
 */
export function Strands({
  curve,
}: {
  curve: (points: Point[], box: { width: number; height: number }) => Curve | null;
}) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const section = canvas?.closest('section');
    const context = canvas?.getContext('2d');
    if (!canvas || !section || !context) return;

    const paint = () => {
      const box = section.getBoundingClientRect();
      const { offsetWidth: width, offsetHeight: height } = section;
      const points = [...section.querySelectorAll('[data-strand]')].map((element) => {
        const at = element.getBoundingClientRect();
        return { x: at.x - box.x + at.width / 2, y: at.y - box.y + at.height / 2 };
      });
      const scale = Math.min(devicePixelRatio, 2);
      canvas.width = width * scale;
      canvas.height = height * scale;
      context.setTransform(scale, 0, 0, scale, 0, 0);
      context.strokeStyle = getComputedStyle(canvas).color;
      const path = curve(points, { width, height });
      if (path) draw(context, path);
      canvas.dataset.ready = '';
    };

    const sizes = new ResizeObserver(paint);
    // The points move with the text, so wait for the fonts.
    void document.fonts.ready.then(() => sizes.observe(section));
    const dark = matchMedia('(prefers-color-scheme: dark)');
    dark.addEventListener('change', paint);
    return () => {
      sizes.disconnect();
      dark.removeEventListener('change', paint);
    };
  }, [curve]);

  return (
    <div aria-hidden="true" className="contents">
      <canvas
        ref={ref}
        className="strands pointer-events-none absolute inset-0 -z-10 size-full text-ink"
      />
    </div>
  );
}
