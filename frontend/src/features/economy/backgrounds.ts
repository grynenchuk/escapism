/*
 * Page backgrounds. All are drawn here, faintly, so that text on top stays as readable as on plain
 * paper. An item only names a pattern or a drawing and its colours.
 */

export interface BackgroundValue {
  kind?: string;
  colours?: string[];
  pattern?: string;
  art?: string;
}

export interface Backdrop {
  image: string;
  size: string;
}

const svg = (body: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 800 600' preserveAspectRatio='xMidYMax slice'>${body}</svg>`,
  )}")`;

const stars = Array.from({ length: 70 }, (_, at) => {
  // Fixed positions, spread by the golden angle, so the sky looks the same every time.
  const x = (at * 137.508) % 800;
  const y = (at * 89.77) % 600;
  return `<circle cx='${x.toFixed(0)}' cy='${y.toFixed(0)}' r='${String(1 + (at % 3))}'/>`;
}).join('');

const waves = [380, 420, 460, 500, 540]
  .map(
    (y, at) =>
      `<path opacity='${String(0.16 + at * 0.05)}' d='M0 ${String(y)}q100-60 200 0t200 0t200 0t200 0'/>`,
  )
  .join('');

const rays = Array.from({ length: 11 }, (_, at) => {
  const angle = Math.PI * ((at + 0.5) / 11);
  const point = (r: number) =>
    `${(400 - Math.cos(angle) * r).toFixed(0)} ${(600 - Math.sin(angle) * r).toFixed(0)}`;
  return `<path d='M${point(230)}L${point(420)}'/>`;
}).join('');

const ART: Record<string, string> = {
  waves: svg(`<g fill='none' stroke='#4f7fb8' stroke-width='2'>${waves}</g>`),
  dawn: svg(
    `<circle cx='400' cy='600' r='190' fill='#f0a23c' opacity='.2'/><g stroke='#f0a23c' stroke-width='3' opacity='.18'>${rays}</g>`,
  ),
  peaks: svg(
    `<path fill='#5b7a99' opacity='.13' d='M0 600V430l140-150 110 110 130-190 150 210 100-90 170 160v120z'/><path fill='#5b7a99' opacity='.18' d='M0 600V500l190-120 150 120 170-140 180 130 110-50v160z'/>`,
  ),
  constellation: svg(
    `<g fill='#8a7fd0' opacity='.35'>${stars}</g><path fill='none' stroke='#8a7fd0' opacity='.22' d='M80 120l90 60 120-30 40 100M520 90l70 80 110-10M460 420l60 70 100-30 70 60'/>`,
  ),
};

const tint = (colour: string, share: number) =>
  `color-mix(in srgb, ${colour} ${String(share)}%, transparent)`;

export function backdrop(value: BackgroundValue, imageUrl: string | null): Backdrop | null {
  if (value.kind === 'gradient' && value.colours?.length) {
    const [one = '', two = one, three] = value.colours;
    const layers = [
      `radial-gradient(90% 70% at 0% 0%, ${tint(one, 22)}, transparent 70%)`,
      `radial-gradient(90% 70% at 100% 100%, ${tint(two, 22)}, transparent 70%)`,
    ];
    if (three)
      layers.push(`radial-gradient(60% 50% at 100% 0%, ${tint(three, 18)}, transparent 70%)`);
    return { image: layers.join(', '), size: 'auto' };
  }
  if (value.kind === 'texture') {
    const line = tint('var(--field)', 22);
    const faint = tint('var(--field)', 14);
    const patterns: Record<string, Backdrop> = {
      dots: { image: `radial-gradient(${line} 1px, transparent 1.5px)`, size: '22px 22px' },
      lines: {
        image: `linear-gradient(transparent calc(100% - 1px), ${line} 0)`,
        size: '100% 2rem',
      },
      grid: {
        image: `linear-gradient(${faint} 1px, transparent 1px), linear-gradient(90deg, ${faint} 1px, transparent 1px)`,
        size: '28px 28px',
      },
      grain: {
        image: `radial-gradient(${line} 0.6px, transparent 1px), radial-gradient(${faint} 0.6px, transparent 1px)`,
        size: '7px 7px, 11px 13px',
      },
    };
    return patterns[value.pattern ?? ''] ?? null;
  }
  if (value.kind === 'art') {
    const image = ART[value.art ?? ''];
    return image ? { image, size: 'cover' } : null;
  }
  if (value.kind === 'image' && imageUrl) {
    const veil = tint('var(--paper)', 86);
    return { image: `linear-gradient(${veil}, ${veil}), url("${imageUrl}")`, size: 'cover' };
  }
  return null;
}
