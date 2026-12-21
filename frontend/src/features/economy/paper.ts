import './paper.css';

/** The sheet a person writes on, as the shop describes it. */
export interface PaperValue {
  paper: string;
  ink: string;
  line: string;
  texture: 'plain' | 'ruled' | 'grid' | 'dots' | 'grain';
  edge: Edge;
}

type Edge = 'straight' | 'torn' | 'deckle' | 'burnt';
type Point = [number, number];

/*
 * Edges are drawn, not cut with a polygon: each side is a long strip that repeats, so a short note and
 * a novel have the same fine edge, and nothing is redrawn while the sheet grows under the typing.
 */
const LENGTH = 720;
/** How far, in pixels, an edge may eat into the sheet. */
const DEPTH = { straight: 0, torn: 20, deckle: 7, burnt: 15 } as const;
const CHAR = 96;

/** The same numbers for the same seed, so a sheet looks the same every time. */
function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
}

/** Smooth noise from 0 to 1 that meets itself at the end of the strip. */
function wave(next: () => number, knots: number): (x: number) => number {
  const heights = Array.from({ length: knots }, next);
  return (x) => {
    const at = ((((x / LENGTH) % 1) + 1) % 1) * knots;
    const from = Math.floor(at);
    const ease = (1 - Math.cos((at - from) * Math.PI)) / 2;
    const a = heights[from % knots] ?? 0;
    const b = heights[(from + 1) % knots] ?? 0;
    return a + (b - a) * ease;
  };
}

/** Long bends, ragged fibres over them, and (when burnt) a few deeper bites. */
function contour(edge: 'deckle' | 'burnt', seed: number): Point[] {
  const next = random(seed);
  const bends = wave(next, edge === 'burnt' ? 9 : 11);
  const ragged = wave(next, 47);
  const fibres = wave(next, 190);
  const points: Point[] = [];
  // Past both ends, so a blurred line has no seam where the strip repeats.
  for (let x = -CHAR; x <= LENGTH + CHAR; x += 2) {
    const bend = edge === 'burnt' ? bends(x) ** 2 : bends(x);
    const depth = bend * 0.55 + ragged(x) * 0.28 + fibres(x) * 0.17;
    points.push([x, depth * DEPTH[edge]]);
  }
  return points;
}

type Side = 'top' | 'right' | 'bottom' | 'left';
const SIDES: Side[] = ['top', 'right', 'bottom', 'left'];

/** Lays a strip drawn along the top edge against another side. */
const TURN: Record<Side, (depth: number) => string> = {
  top: () => '',
  bottom: (depth) => `matrix(1 0 0 -1 0 ${String(depth)})`,
  left: () => 'matrix(0 1 1 0 0 0)',
  right: (depth) => `matrix(0 1 -1 0 ${String(depth)} 0)`,
};

/**
 * The outer row of a strip is left empty and hangs outside the sheet: scaled, a repeating picture
 * blends its first row into its last, which would draw a hairline along the inner side.
 */
function strip(side: Side, reach: number, drawing: string, length = LENGTH): string {
  const depth = reach + 1;
  const [w, h] = side === 'top' || side === 'bottom' ? [length, depth] : [depth, length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${String(w)}" height="${String(h)}"><clipPath id="c"><rect x="-99" width="999" height="999"/></clipPath><g clip-path="url(#c)" transform="${TURN[side](depth)} translate(0 1)">${drawing}</g></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}

const path = (points: Point[]) => points.map(([x, y]) => `${String(x)} ${y.toFixed(1)}`).join('L');

/** The scorch along a burnt edge: a thin black rim that fades through brown into the paper. */
function scorch(line: string): string {
  const stroke = (colour: string, width: number, opacity: number, blur: number) =>
    `<path d="M${line}" fill="none" stroke="${colour}" stroke-width="${String(width)}" opacity="${String(opacity)}"${blur ? ` filter="url(#b${String(blur)})"` : ''}/>`;
  const blur = (by: number) =>
    `<filter id="b${String(by)}" filterUnits="userSpaceOnUse" x="-150" y="-90" width="1020" height="240"><feGaussianBlur stdDeviation="${String(by)}"/></filter>`;
  return (
    blur(14) +
    blur(5) +
    blur(1) +
    stroke('#9a5a1c', 46, 0.34, 14) +
    stroke('#5d2c0a', 17, 0.55, 5) +
    stroke('#1d0f06', 5, 0.92, 1)
  );
}

/** Holes where the spiral was, the paper between some of them torn through to the edge. */
function perforation(): string {
  const next = random(7);
  let holes = '';
  for (let x = 12; x < LENGTH; x += 24) {
    holes += `<rect x="${String(x - 4)}" y="8" width="8" height="8" rx="2"/>`;
    const lean = (next() - 0.5) * 5;
    const gap = 0.8 + next() * 2.6;
    holes += `<path d="M${(x + lean - gap).toFixed(1)} 0L${(x + lean + gap).toFixed(1)} 0L${String(x + 1)} 9L${String(x - 1)} 9Z"/>`;
  }
  return holes;
}

const drawn = new Map<Edge, Record<string, string>>();

/** Variables for paper.css: what each side bites out of the sheet, and the scorch left on it. */
export function edgeStyle(edge: Edge): Record<string, string> {
  const known = drawn.get(edge);
  if (known) return known;
  const style: Record<string, string> = {};
  if (edge === 'torn') {
    style['--bite-top'] = strip('top', DEPTH.torn, perforation());
  } else if (edge !== 'straight') {
    SIDES.forEach((side, at) => {
      const points = contour(edge, 4099 * (at + 3));
      const line = path(points);
      const bite = `<path d="M${String(-CHAR)} 0L${line}L${String(LENGTH + CHAR)} 0Z"/>`;
      style[`--bite-${side}`] = strip(side, DEPTH[edge], bite);
      if (edge === 'burnt') style[`--scorch-${side}`] = strip(side, CHAR, scorch(line));
    });
  }
  drawn.set(edge, style);
  return style;
}

/** The colours of a sheet and its edge, as variables for the element that shows it. */
export function sheetStyle(value: PaperValue): Record<string, string> {
  return {
    '--sheet-paper': value.paper,
    '--sheet-ink': value.ink,
    '--sheet-line': value.line,
    ...edgeStyle(value.edge),
  };
}

/**
 * Dresses every writing field (`.writing-paper`) in the chosen sheet. The colours are variables on the
 * page, so the fields follow without knowing about the shop.
 */
export function applyPaper(value: PaperValue | undefined, root = document.documentElement): void {
  for (const name of Array.from(root.style)) {
    if (/^--(sheet|bite|scorch)-/.test(name)) root.style.removeProperty(name);
  }
  if (value) {
    for (const [name, set] of Object.entries(sheetStyle(value))) root.style.setProperty(name, set);
    root.dataset['paper'] = value.edge;
    root.dataset['paperTexture'] = value.texture;
  } else {
    delete root.dataset['paper'];
    delete root.dataset['paperTexture'];
  }
}
