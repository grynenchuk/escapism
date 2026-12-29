/*
 * The shape of the garland, in pixels. It is one line: it comes down from above the screen, makes two
 * wide loops around the name of the site, and goes on in a calm wave along the header. The loops are
 * sized by the letters, while the wire and its lights are the same all the way, so nothing looks shrunk
 * around the name.
 */

export interface Point {
  x: number;
  y: number;
}
export type Curve = readonly [from: Point, a: Point, b: Point, to: Point];

export interface Bulb extends Point {
  size: number;
  /** A drop below the wire; otherwise a bead on it. */
  hangs: boolean;
}

/** Half a wave: long and shallow, like a stroke of a pen. */
const WAVE = 96;
/** Along the wire, from one light to the next. */
const APART = 34;

/** The loops around a name `width` wide in letters of `size`. Zero is its left edge, halfway up. */
export function loops(width: number, size: number) {
  // The first number is a share of the width, the second and the third are in letters.
  const at = (share: number, beside: number, y: number): Point => ({
    x: share * width + beside * size,
    y: y * size,
  });
  // From far above the name, past the edge of the screen: the wire has no beginning to be seen.
  const over: Curve[] = [
    [at(0.66, 0, -3.4), at(0.5, 0, -1.2), at(0, -0.38, -1.15), at(0, -0.38, -0.05)],
  ];
  const across: Curve[] = [
    [at(0, -0.38, -0.05), at(0, -0.38, 0.72), at(0.28, 0, 0.72), at(0.52, 0, 0.62)],
    [at(0.52, 0, 0.62), at(0.78, 0, 0.51), at(1, 0.5, 0.5), at(1, 0.5, -0.08)],
  ];
  const behind: Curve[] = [
    [at(1, 0.5, -0.08), at(1, 0.5, -0.78), at(0.8, 0, -0.9), at(0.55, 0, -0.76)],
    [at(0.55, 0, -0.76), at(0.3, 0, -0.62), at(0, -0.62, -0.6), at(0, -0.62, 0.14)],
  ];
  const under: Curve[] = [
    [at(0, -0.62, 0.14), at(0, -0.62, 1.02), at(0.25, 0, 1.06), at(0.6, 0, 1.06)],
  ];
  return { over, across, behind, under };
}

/** From `start` to the end of the header, level at every crest, so there is no corner anywhere. */
export function wave(start: Point, width: number, low: number, high: number): Curve[] {
  const count = Math.max(2, Math.round((width - start.x) / WAVE));
  const step = (width - start.x) / count;
  let from = start;
  return Array.from({ length: count }, (_, index) => {
    const to = { x: start.x + step * (index + 1), y: index % 2 ? high : low };
    const curve: Curve = [
      from,
      { x: from.x + step / 2, y: from.y },
      { x: to.x - step / 2, y: to.y },
      to,
    ];
    from = to;
    return curve;
  });
}

/** How far past the right edge of a panel its wire goes: beyond the screen, as if it came from nowhere. */
const FAR = 240;

/**
 * Wound around the corner of a panel `width` wide whose top edge is at `top`. The wire crosses the front,
 * bends around the left edge, passes behind, comes back over the top edge past the title, and goes off to
 * the right twisted with itself.
 */
export function wound(width: number, top: number, first: number, low: number, high: number) {
  const left = { x: 0, y: first };
  const at = (x: number, y: number): Point => ({ x, y: first + y });
  const side = at(-12, 13);
  const across: Curve[] = [
    [at(0, 27), at(-7, 26), at(-12, 21), side],
    [side, at(-12, 5), at(-7, 0), left],
    ...wave(left, width + FAR, low, high),
  ];

  const crest = { x: width * 0.47, y: top - 8 };
  const joint = { x: width * 0.8, y: high };
  const over: Curve[] = [
    [
      { x: crest.x - 13, y: top },
      { x: crest.x - 12, y: top - 5 },
      { x: crest.x - 6, y: crest.y },
      crest,
    ],
    [crest, { x: crest.x + 22, y: crest.y }, { x: crest.x + width * 0.06, y: joint.y }, joint],
    ...wave(joint, width + FAR, low, high),
  ];
  return { across, over };
}

export function draw(curves: Curve[]): string {
  const at = ({ x, y }: Point) => `${x.toFixed(1)} ${y.toFixed(1)}`;
  return curves
    .map(([from, a, b, to], index) => {
      const joined = curves[index - 1]?.[3] === from;
      return `${joined ? '' : `M${at(from)}`}C${at(a)} ${at(b)} ${at(to)}`;
    })
    .join('');
}

export function move(curves: Curve[], x: number, y: number): Curve[] {
  const by = (point: Point) => ({ x: point.x + x, y: point.y + y });
  return curves.map(([from, a, b, to]) => [by(from), by(a), by(b), by(to)]);
}

/** Lights at equal distances along the curves, large and small in turn. */
export function bulbs(curves: Curve[], hangs: boolean, first = APART / 2): Bulb[] {
  const found: Bulb[] = [];
  let left = first;
  let before: Point | undefined;
  for (const [from, a, b, to] of curves) {
    for (let step = 0; step <= 40; step++) {
      const t = step / 40;
      const back = 1 - t;
      const along = (axis: 'x' | 'y') =>
        back ** 3 * from[axis] +
        3 * back ** 2 * t * a[axis] +
        3 * back * t ** 2 * b[axis] +
        t ** 3 * to[axis];
      const point = { x: along('x'), y: along('y') };
      if (before) left -= Math.hypot(point.x - before.x, point.y - before.y);
      before = point;
      if (left <= 0) {
        found.push({ ...point, size: found.length % 2 ? 0.85 : 1.15, hangs });
        left += APART;
      }
    }
  }
  return found;
}
