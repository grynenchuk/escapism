import './badge.css';

import { type CSSProperties, useId } from 'react';

import type { Design } from './api';
import { BADGE_ART } from './badgeArt';
import { BADGE_EMBLEMS } from './badgeEmblems';
import { Facets } from './Emblem';
import { EMBLEMS } from './emblems';
import { CUT_ICONS, ICONS } from './icons';

interface BadgeValue {
  icon: string;
  colours: string[];
}

/** The characters of the first Escapism start at this number; the sheet holds them eight in a row. */
const CHARACTERS = 100;
const IN_ROW = 8;
const ROWS = 4;

/** The number a badge had in the first Escapism; null for the others. */
function oldNumber(slug: string): number | null {
  const found = /^old-badge-(\d+)$/.exec(slug);
  return found ? Number(found[1]) : null;
}

/**
 * A badge as a small light figure, without a medal around it: next to a name it should be read as a
 * sign, not as a second avatar. The characters of the first Escapism look as they did
 * there; the rest are modelled, with light and depth, so that they stay fine up close too.
 */
export function BadgeMark({ design, size = 16 }: { design: Design; size?: number }) {
  // Gradients are found by name across the page, so each badge needs its own.
  const id = `bd${useId().replace(/\W/g, '')}`;
  const { icon, colours } = design.value as unknown as BadgeValue;
  const [one = '#7b869c', two = one] = colours;
  const number = oldNumber(design.slug);
  const plain = number !== null && number < CHARACTERS;
  const bright = number !== null && number >= CHARACTERS + IN_ROW * ROWS;
  const face = number === null ? -1 : number - CHARACTERS;
  const art = number === null ? undefined : BADGE_ART[number];
  const emblem = BADGE_EMBLEMS[icon] ?? EMBLEMS[CUT_ICONS[icon] ?? ''];
  const Icon = ICONS[icon];

  const figure = () => {
    if (face >= 0 && face < IN_ROW * ROWS)
      return (
        <span
          className="cos-badge-face"
          style={{
            backgroundPosition: `${String(((face % IN_ROW) * 100) / (IN_ROW - 1))}% ${String((Math.floor(face / IN_ROW) * 100) / (ROWS - 1))}%`,
          }}
        />
      );
    if (art)
      return (
        <svg viewBox="0 0 48 48">
          <defs>
            <linearGradient id={`${id}m`} x1="0.15" y1="0" x2="0.75" y2="1">
              <stop offset="0" stopColor="var(--bd-one)" />
              <stop
                offset="0.55"
                stopColor="color-mix(in oklab, var(--bd-one) 35%, var(--bd-two))"
              />
              <stop offset="1" stopColor="var(--bd-two)" />
            </linearGradient>
          </defs>
          {art({ main: `url(#${id}m)`, light: 'var(--bd-one)', deep: 'var(--bd-two)' })}
        </svg>
      );
    if (emblem)
      return (
        <svg viewBox="0 0 64 64">
          <defs>
            {[
              ['var(--bd-pale)', 'var(--bd-one)'],
              ['var(--bd-one)', 'var(--bd-two)'],
              ['var(--bd-two)', 'var(--em-deep)'],
            ].map(([from, to], at) => (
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
          </defs>
          <Facets facets={emblem.half ?? []} metal={`${id}m`} />
          <g transform="matrix(-1 0 0 1 64 0)" className="emblem-shade">
            <Facets facets={emblem.half ?? []} metal={`${id}m`} />
          </g>
          <Facets facets={emblem.whole ?? []} metal={`${id}m`} />
        </svg>
      );
    return Icon ? <Icon strokeWidth={2} /> : null;
  };

  return (
    <span
      className={`cos-badge ${plain ? 'is-plain' : ''} ${bright ? 'is-bright' : ''}`}
      style={{ '--one': one, '--two': two, '--size': `${String(size)}px` } as CSSProperties}
      // A decoration bought with Sparks, not a mark of a verified identity.
      role="img"
      aria-label={`Значок «${design.name}»`}
      title={`Значок «${design.name}»`}
    >
      {figure()}
    </span>
  );
}
