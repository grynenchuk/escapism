import './cosmetics.css';

import { type CSSProperties, useId } from 'react';

import { type Appearance, type Design, useDesigns } from './api';
import { tile } from './backgrounds';
import { BadgeMark } from './Badge';
import { Facets } from './Emblem';
import type { Facet } from './emblems';
import { ICONS } from './icons';
import { CROWN_GOLD } from './metals';

/* How worn items look. Used next to names everywhere, and by the shop's previews. */

function WornBadge({ slug, size }: { slug: string; size: number }) {
  const design = useDesigns()?.get(slug);
  return design ? <BadgeMark design={design} size={size} /> : null;
}

/** The left half of the crown; the right one is its reflection, in shade. */
const CROWN: Facet[] = [
  [2, 'M32 11L22 29L6 17L11 41L32 41Z'],
  [1, 'M6 17L22 29L18 41L11 41Z'],
  [1, 'M32 11L22 29L32 34Z'],
  [1, 'M11 44L32 44L32 50L12 50Z'],
  [1, 'M2.4 13.4a3.6 3.6 0 1 0 7.2 0a3.6 3.6 0 1 0-7.2 0Z'],
];

/** The crown next to the name of someone with Premium, cut from the same gold as the badges. */
function PremiumMark({ size }: { size: number }) {
  // Each crown names its own gradients: a shared name would break when the first one is hidden.
  const id = `cr${useId().replace(/\W/g, '')}`;
  return (
    <span className="cos-premium" role="img" aria-label="Преміум" title="Преміум">
      <svg aria-hidden="true" width={size * 1.2} height={size} viewBox="0 0 64 53.3">
        <defs>
          {CROWN_GOLD.map(([light, dark], at) => (
            <linearGradient
              key={light}
              id={`${id}${String(at + 1)}`}
              gradientUnits="userSpaceOnUse"
              x1="16"
              y1="2"
              x2="36"
              y2="54"
            >
              <stop offset="0" stopColor={light} />
              <stop offset="1" stopColor={dark} />
            </linearGradient>
          ))}
        </defs>
        {/* A hair of shadow round the metal, or its light side is lost on white paper. */}
        <g stroke={CROWN_GOLD[2][1]} strokeOpacity="0.8" strokeWidth="2" strokeLinejoin="round">
          <path d="M6 17L22 29L32 11L42 29L58 17L53 41L11 41ZM11 44L53 44L52 50L12 50ZM2.4 13.4a3.6 3.6 0 1 0 7.2 0a3.6 3.6 0 1 0-7.2 0ZM54.4 13.4a3.6 3.6 0 1 0 7.2 0a3.6 3.6 0 1 0-7.2 0ZM27.8 7a4.2 4.2 0 1 0 8.4 0a4.2 4.2 0 1 0-8.4 0Z" />
        </g>
        <Facets facets={CROWN} metal={id} />
        <g transform="matrix(-1 0 0 1 64 0)" className="emblem-shade">
          <Facets facets={CROWN} metal={id} />
        </g>
        <Facets
          facets={[
            [1, 'M27.8 7a4.2 4.2 0 1 0 8.4 0a4.2 4.2 0 1 0-8.4 0Z'],
            [0, 'M32 24.5L37 31.5L32 38.5L27 31.5Z'],
          ]}
          metal={id}
        />
      </svg>
    </span>
  );
}

/** The badge a person wears, to put right after their name. Nothing if they wear none. */
export function UserBadge({
  appearance,
  size = 16,
}: {
  appearance?: Appearance | undefined;
  size?: number;
}) {
  const slug = appearance?.['badge'];
  const premium = Boolean(appearance?.['premium']);
  if (!slug && !premium) return null;
  return (
    <span className="cos-worn">
      {slug ? <WornBadge slug={slug} size={Math.round(size * 1.3)} /> : null}
      {premium ? <PremiumMark size={size} /> : null}
    </span>
  );
}

/** The badge on the edge of an avatar that has no name beside it. */
export function PinnedBadge({ appearance }: { appearance?: Appearance | undefined }) {
  const slug = appearance?.['badge'];
  return slug ? (
    <span className="cos-pinned">
      <WornBadge slug={slug} size={22} />
    </span>
  ) : null;
}

/** Frame, emblem and effect around an avatar, as class names, variables and an icon. */
export function dress(
  designs: Map<string, Design> | undefined,
  appearance: Appearance | undefined,
) {
  const find = (slot: string) => {
    const slug = appearance?.[slot];
    return slug ? designs?.get(slug) : undefined;
  };
  const frame = find('frame')?.value as { style: string; colours: string[] } | undefined;
  const icon = find('icon')?.value as { icon: string } | undefined;
  const avatar = find('avatar')?.value as { glyph: string; colours: string[] } | undefined;
  const effect = find('effect')?.value as { effect: string } | undefined;
  const [one = 'transparent', two = one, three = one] = frame?.colours ?? [];
  const classes = [
    frame ? `cos-frame is-${frame.style}` : '',
    effect ? `cos-effect is-${effect.effect}` : '',
  ];
  return {
    className: classes.filter(Boolean).join(' '),
    style: {
      ...(frame ? { '--frame-1': one, '--frame-2': two, '--frame-3': three } : {}),
    } as CSSProperties,
    Icon: icon ? ICONS[icon.icon] : undefined,
    emblem: avatar
      ? { ...avatar, premium: Boolean(appearance?.['avatar']?.startsWith('premium-')) }
      : undefined,
  };
}

interface PlateValue {
  icon: string;
  border: string;
  paper: string;
  ink: string;
}

/** An ex libris: the mark a reader puts in their books, here with their own name on it. */
export function Bookplate({ design, name }: { design: Design; name: string }) {
  const value = design.value as unknown as PlateValue;
  const Icon = ICONS[value.icon];
  return (
    <span
      className={`cos-plate is-${value.border}`}
      style={{ '--plate-paper': value.paper, '--plate-ink': value.ink } as CSSProperties}
      role="img"
      aria-label={`Екслібрис: з книг, які читає ${name}`}
    >
      <span className="cos-plate-in" aria-hidden="true">
        <i lang="la">Ex libris</i>
        {Icon ? <Icon size={38} strokeWidth={1.25} /> : null}
        <b>{name}</b>
      </span>
    </span>
  );
}

/** Spines side by side on a shelf, each with its own gilt bands, as a tile as high as the cover. */
function spines(one: string, two: string, gilt: string): string {
  const books: [number, number, string][] = [
    [30, 6, one],
    [22, 18, two],
    [36, 2, two],
    [18, 24, gilt],
    [28, 12, one],
    [40, 8, two],
    [20, 20, one],
    [34, 4, one],
    [24, 14, two],
  ];
  let x = 0;
  const drawn = books.map(([width, top, colour], at) => {
    const left = x;
    x += width;
    const band = colour === gilt ? one : gilt;
    return `<path fill='${colour}' stroke='#000000' stroke-opacity='.4' d='M${String(left)} 121V${String(top)}h${String(width)}V121z'/><path stroke='${band}' stroke-width='2' d='M${String(left + 3)} ${String(top + 12 + (at % 3) * 4)}h${String(width - 6)}M${String(left + 3)} ${String(top + 18 + (at % 3) * 4)}h${String(width - 6)}M${String(left + 3)} ${String(104 - (at % 2) * 8)}h${String(width - 6)}'/>`;
  });
  return tile(`<rect width='${String(x)}' height='120' fill='#1d1512'/>${drawn.join('')}`, x, 120);
}

export function coverStyle(design: Design | undefined): CSSProperties | undefined {
  const value = design?.value as { pattern: string; colours: string[] } | undefined;
  if (!value) return undefined;
  const [one = '', two = one, three = two] = value.colours;
  const base = `linear-gradient(120deg, ${one}, ${two})`;
  const patterns: Record<string, string> = {
    plain: base,
    stripes: `repeating-linear-gradient(45deg, ${three}55 0 14px, transparent 14px 34px), ${base}`,
    stars: `radial-gradient(#ffffffcc 1px, transparent 1.8px) 0 0 / 46px 38px, radial-gradient(#ffffff88 1px, transparent 1.6px) 23px 19px / 62px 54px, ${base}`,
    waves: `radial-gradient(circle at 50% 120%, transparent 45%, ${three}66 46% 52%, transparent 53%) 0 0 / 70px 36px, ${base}`,
    arches: `radial-gradient(circle at 50% 100%, ${three}88 0 40%, transparent 41%) 0 0 / 56px 56px, ${base}`,
    aurora: `radial-gradient(70% 90% at 20% 110%, ${two}aa, transparent 70%), radial-gradient(60% 80% at 80% 120%, ${three}aa, transparent 70%), radial-gradient(#ffffffaa 0.8px, transparent 1.4px) 0 0 / 40px 34px, linear-gradient(180deg, ${one}, ${one})`,
    mesh: `radial-gradient(60% 80% at 15% 20%, ${one}, transparent 70%), radial-gradient(60% 80% at 85% 30%, ${two}, transparent 70%), radial-gradient(70% 90% at 50% 110%, ${three}, transparent 70%), ${base}`,
    petals: `radial-gradient(ellipse 7px 4px, ${three}aa 60%, transparent 70%) 0 0 / 48px 40px, radial-gradient(ellipse 5px 3px, #ffffffcc 60%, transparent 70%) 24px 20px / 48px 40px, ${base}`,
    grid: `linear-gradient(${three}44 1px, transparent 1px) 0 0 / 22px 22px, linear-gradient(90deg, ${three}44 1px, transparent 1px) 0 0 / 22px 22px, ${base}`,
    books: `${spines(one, two, three)} 0 0 / auto 100%, ${base}`,
    scales: `radial-gradient(circle at 50% 0, transparent 14px, ${three}88 15px 16px, transparent 17px) 0 0 / 34px 20px, radial-gradient(circle at 50% 0, transparent 14px, ${three}88 15px 16px, transparent 17px) 17px 10px / 34px 20px, ${base}`,
    rays: `repeating-conic-gradient(from 0deg at 50% 120%, ${three}55 0 6deg, transparent 6deg 14deg), radial-gradient(circle at 50% 120%, ${one}, ${two})`,
  };
  return { background: patterns[value.pattern] ?? base };
}
