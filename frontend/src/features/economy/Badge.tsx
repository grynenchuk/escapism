import './badge.css';

import { type CSSProperties, useId } from 'react';

import type { Design } from './api';
import { BADGE_EMBLEMS } from './badgeEmblems';
import { Facets } from './Emblem';
import { EMBLEMS } from './emblems';
import { CUT_ICONS, ICONS } from './icons';

interface BadgeValue {
  icon: string;
  shape: string;
  colours: string[];
  shine?: boolean;
  finish?: string;
}

/** An outline with `count` rays, or rounded lobes, on a 100 by 100 field. */
function rayed(count: number, outer: number, inner: number, round: boolean): string {
  const at = (step: number, r: number) => {
    const angle = (step / count - 0.5) * Math.PI;
    return `${(50 + r * Math.cos(angle)).toFixed(1)} ${(50 + r * Math.sin(angle)).toFixed(1)}`;
  };
  const steps = Array.from({ length: count }, (_, ray) => ray * 2);
  return round
    ? `M${at(-1, inner)}${steps.map((step) => `Q${at(step, outer)} ${at(step + 1, inner)}`).join('')}Z`
    : `M${steps.map((step) => `${at(step, outer)}L${at(step + 1, inner)}`).join('L')}Z`;
}

const CIRCLE = 'M2 50a48 48 0 1 0 96 0a48 48 0 1 0-96 0Z';
/** Each outline, and how large the figure in it may be. */
const SHAPES: Record<string, [outline: string, figure: number]> = {
  circle: [CIRCLE, 0.94],
  shield: ['M50 1C63 9 79 12 95 11C99 52 86 82 50 99C14 82 1 52 5 11C21 12 37 9 50 1Z', 0.86],
  diamond: ['M45 4Q50-1 55 4L96 45Q101 50 96 55L55 96Q50 101 45 96L4 55Q-1 50 4 45Z', 0.74],
  hexagon: [
    'M31 4L69 4Q74 4 76 8L97 46Q99 50 97 54L76 92Q74 96 69 96L31 96Q26 96 24 92L3 54Q1 50 3 46L24 8Q26 4 31 4Z',
    0.9,
  ],
  squircle: ['M50 2C88 2 98 12 98 50C98 88 88 98 50 98C12 98 2 88 2 50C2 12 12 2 50 2Z', 0.98],
  seal: [rayed(14, 54, 43, true), 0.86],
  star: [rayed(10, 50, 40, false), 0.82],
  heart: ['M50 96C22 78 2 58 2 34C2 6 36-4 50 19C64-4 98 6 98 34C98 58 78 78 50 96Z', 0.76],
};

const SILVER = [
  ['#ffffff', '#d3dae6'],
  ['#c3ccda', '#8893a8'],
  ['#8994a9', '#4b566b'],
] as const;
const GOLD = [
  ['#fffbe6', '#f6d47c'],
  ['#efc25a', '#b87d1f'],
  ['#b47c24', '#6b4209'],
] as const;

/** About a centre, so an outline can be set inside itself. */
const inset = (scale: number) =>
  `translate(${String(50 - 50 * scale)} ${String(50 - 50 * scale)}) scale(${String(scale)})`;

/**
 * A badge as a small piece of jewellery: a bevelled metal rim, jewel enamel and a figure cut from the
 * same metal. The plainest are silver, dearer ones gold, and the rarest have a rim of turning colours.
 */
export function BadgeMark({ design, size = 16 }: { design: Design; size?: number }) {
  // Gradients are found by name across the page, so each badge needs its own.
  const id = `bd${useId().replace(/\W/g, '')}`;
  const { icon, shape, colours, shine, finish } = design.value as unknown as BadgeValue;
  const [one = '#7b869c', two = one, three = two] = colours;
  const [outline, room] = SHAPES[shape] ?? [CIRCLE, 0.94];
  const metals = finish === 'metal' && !shine ? SILVER : GOLD;
  const holo = finish === 'holo';
  const emblem = BADGE_EMBLEMS[icon] ?? EMBLEMS[CUT_ICONS[icon] ?? ''];
  const Icon = emblem ? undefined : ICONS[icon];
  const [light, middle, dark] = metals;
  return (
    <span
      className={`cos-badge ${holo ? 'is-holo' : ''} ${shine ? 'is-shiny' : ''}`}
      style={
        {
          '--one': one,
          '--two': two,
          '--three': three,
          '--size': `${String(size)}px`,
        } as CSSProperties
      }
      // A decoration bought with Sparks, not a mark of a verified identity.
      role="img"
      aria-label={`Значок «${design.name}»`}
      title={`Значок «${design.name}»`}
    >
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <defs>
          <linearGradient id={`${id}r`} x1="0.1" y1="0" x2="0.9" y2="1">
            <stop offset="0" stopColor={light[0]} />
            <stop offset="0.28" stopColor={middle[0]} />
            <stop offset="0.5" stopColor={dark[0]} />
            <stop offset="0.7" stopColor={light[1]} />
            <stop offset="1" stopColor={dark[1]} />
          </linearGradient>
          {/* The inner slope of the rim catches the light from the other side. */}
          <linearGradient id={`${id}s`} x1="0.1" y1="0" x2="0.9" y2="1">
            <stop offset="0" stopColor={dark[1]} />
            <stop offset="0.55" stopColor={middle[1]} />
            <stop offset="1" stopColor={light[0]} />
          </linearGradient>
          {holo ? (
            <linearGradient id={`${id}h`} x1="0" y1="0" x2="1" y2="1">
              {[one, one, '#ffffff', two, three, '#ffffff', one, two].map((colour, at) => (
                <stop key={at} offset={at / 7} stopColor={colour} />
              ))}
            </linearGradient>
          ) : null}
          <radialGradient id={`${id}e`} cx="0.38" cy="0.24" r="0.86">
            <stop offset="0" stopColor="var(--bd-lit)" />
            <stop offset="0.6" stopColor="var(--bd-body)" />
            <stop offset="1" stopColor="var(--bd-deep)" />
          </radialGradient>
          <linearGradient id={`${id}g`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.42" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0.03" />
          </linearGradient>
          {metals.map(([from, to], at) => (
            <linearGradient
              key={from}
              id={`${id}m${String(at + 1)}`}
              gradientUnits="userSpaceOnUse"
              x1="16"
              y1="4"
              x2="44"
              y2="60"
            >
              <stop offset="0" stopColor={from} />
              <stop offset="1" stopColor={to} />
            </linearGradient>
          ))}
          <clipPath id={`${id}c`}>
            <path d={outline} />
          </clipPath>
        </defs>
        {holo ? (
          <g clipPath={`url(#${id}c)`}>
            <rect
              className="cos-badge-holo"
              x="-25"
              y="-25"
              width="150"
              height="150"
              fill={`url(#${id}h)`}
            />
          </g>
        ) : (
          <path d={outline} fill={`url(#${id}r)`} />
        )}
        <path d={outline} transform={inset(0.89)} fill={`url(#${id}s)`} />
        <path d={outline} transform={inset(0.83)} fill={`url(#${id}e)`} />
        <g clipPath={`url(#${id}c)`} transform={inset(0.83)}>
          <ellipse cx="50" cy="8" rx="62" ry="36" fill={`url(#${id}g)`} />
        </g>
        <g
          className="cos-badge-figure"
          transform={`translate(${String(50 - 32 * room)} ${String(50 - 32 * room)}) scale(${String(room)})`}
        >
          {emblem ? (
            <>
              <Facets facets={emblem.half ?? []} metal={`${id}m`} />
              <g transform="matrix(-1 0 0 1 64 0)" className="emblem-shade">
                <Facets facets={emblem.half ?? []} metal={`${id}m`} />
              </g>
              <Facets facets={emblem.whole ?? []} metal={`${id}m`} />
            </>
          ) : null}
          {/* The flag keeps its own colours over the metal. */}
          {icon === 'flag' ? (
            <g opacity="0.82">
              <path d="M15 10C28 3 42 16 60 8L60 28C42 36 28 23 15 30Z" fill="#2f7fe8" />
              <path d="M15 30C28 23 42 36 60 28L60 47C42 55 28 42 15 49Z" fill="#ffd028" />
            </g>
          ) : null}
          {Icon ? <Icon width={64} height={64} stroke={light[1]} strokeWidth={3} /> : null}
        </g>
        <path d={outline} fill="none" stroke={dark[1]} strokeWidth="1.6" opacity="0.55" />
        {shine ? (
          <g clipPath={`url(#${id}c)`}>
            <path className="cos-badge-glint" d="M-34-10L-12-10L-40 110L-62 110Z" fill="#ffffff" />
          </g>
        ) : null}
      </svg>
    </span>
  );
}
