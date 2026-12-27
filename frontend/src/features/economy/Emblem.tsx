import './emblem.css';

import { type CSSProperties, useId } from 'react';

import { EMBLEMS, type Facet } from './emblems';

const TURNS = Array.from({ length: 18 }, (_, at) => at * 10);

function Facets({ facets, metal }: { facets: Facet[]; metal: string }) {
  return facets.map(([tone, path, turn], at) => (
    <path
      key={at}
      d={path}
      fill={tone ? `url(#${metal}${String(tone)})` : 'var(--em-deep)'}
      fillRule="evenodd"
      transform={turn ? `rotate(${String(turn)} 32 32)` : undefined}
    />
  ));
}

/** An emblem alone and in one colour, that of the text around it: for badges. */
export function CutIcon({ glyph, size }: { glyph: string; size: number }) {
  const { whole = [], half = [] } = EMBLEMS[glyph] ?? {};
  const cut = (facets: Facet[]) =>
    facets.map(([tone, path, turn], at) =>
      tone ? (
        <path
          key={at}
          d={path}
          fillRule="evenodd"
          opacity={[1, 1, 0.82, 0.6][tone]}
          transform={turn ? `rotate(${String(turn)} 32 32)` : undefined}
        />
      ) : null,
    );
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 64 64" fill="currentColor">
      {cut(whole)}
      {cut(half)}
      <g transform="matrix(-1 0 0 1 64 0)">{cut(half)}</g>
    </svg>
  );
}

/**
 * A medallion worn instead of initials: a metal emblem on engraved enamel, inside a thin rim. Premium
 * ones are gold with a slow glint; the rest are silver. It fills whatever circle it is put in.
 */
export function Emblem({
  glyph,
  colours,
  premium = false,
}: {
  glyph: string;
  colours: string[];
  premium?: boolean;
}) {
  // Gradients are found by name across the page, so each medallion needs its own.
  const id = `em${useId().replace(/\W/g, '')}`;
  const emblem = EMBLEMS[glyph];
  if (!emblem) return null;
  const [one = '#3a3f6b', two = one] = colours;
  const metals = premium
    ? [
        ['#fffbe6', '#f3cf73'],
        ['#eebf55', '#b67a1c'],
        ['#b27a22', '#694008'],
      ]
    : [
        ['#ffffff', '#cfd6e2'],
        ['#bcc5d4', '#8590a5'],
        ['#7d889e', '#4a5368'],
      ];
  return (
    <span
      className={premium ? 'emblem is-premium' : 'emblem'}
      style={{ '--em-one': one, '--em-two': two } as CSSProperties}
    >
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <defs>
          <radialGradient id={`${id}g`} cx="0.36" cy="0.26" r="0.86">
            <stop offset="0" stopColor="var(--em-lit)" />
            <stop offset="0.55" stopColor="var(--em-body)" />
            <stop offset="1" stopColor="var(--em-deep)" />
          </radialGradient>
          <linearGradient id={`${id}r`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={metals[0]?.[0]} />
            <stop offset="0.3" stopColor={metals[1]?.[0]} />
            <stop offset="0.52" stopColor={metals[2]?.[1]} />
            <stop offset="0.72" stopColor={metals[0]?.[1]} />
            <stop offset="1" stopColor={metals[2]?.[0]} />
          </linearGradient>
          {metals.map(([light, dark], at) => (
            <linearGradient
              key={at}
              id={`${id}m${String(at + 1)}`}
              gradientUnits="userSpaceOnUse"
              x1="16"
              y1="4"
              x2="44"
              y2="60"
            >
              <stop offset="0" stopColor={light} />
              <stop offset="1" stopColor={dark} />
            </linearGradient>
          ))}
        </defs>
        <circle cx="50" cy="50" r="50" fill={`url(#${id}g)`} />
        {/* The engraving of a banknote: one ellipse turned round and round. */}
        <g className="emblem-lines" fill="none" stroke={metals[0]?.[1]} strokeWidth="0.35">
          {TURNS.map((turn) => (
            <ellipse
              key={turn}
              cx="50"
              cy="50"
              rx="44"
              ry="27"
              transform={`rotate(${String(turn)} 50 50)`}
            />
          ))}
        </g>
        <circle cx="50" cy="50" r="48" fill="none" stroke={`url(#${id}r)`} strokeWidth="3.4" />
        <circle
          cx="50"
          cy="50"
          r="44.4"
          fill="none"
          stroke={`url(#${id}r)`}
          strokeWidth="0.7"
          opacity="0.8"
        />
        <g className="emblem-figure" transform="translate(14.8 14.4) scale(1.1)">
          <Facets facets={emblem.whole ?? []} metal={`${id}m`} />
          <Facets facets={emblem.half ?? []} metal={`${id}m`} />
          <g transform="matrix(-1 0 0 1 64 0)" className="emblem-shade">
            <Facets facets={emblem.half ?? []} metal={`${id}m`} />
          </g>
        </g>
      </svg>
    </span>
  );
}
