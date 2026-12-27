import './cosmetics.css';

import { type CSSProperties, useId } from 'react';

import { type Appearance, type Design, useDesigns } from './api';
import { tile } from './backgrounds';
import { CutIcon } from './Emblem';
import { CUT_ICONS, ICONS } from './icons';

/* How worn items look. Used next to names everywhere, and by the shop's previews. */

interface BadgeValue {
  icon: string;
  shape: string;
  colours: string[];
  shine?: boolean;
  finish?: string;
}

export function BadgeMark({ design, size = 16 }: { design: Design; size?: number }) {
  const value = design.value as unknown as BadgeValue;
  const Icon = ICONS[value.icon];
  const cut = CUT_ICONS[value.icon];
  const [one = '#7b869c', two = one, three = two] = value.colours;
  const finish = value.finish && value.finish !== 'flat' ? `is-${value.finish}` : '';
  return (
    <span
      className={`cos-badge is-${value.shape} ${finish} ${value.shine ? 'is-shiny' : ''}`}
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
      {Icon ? <Icon aria-hidden="true" size={Math.round(size * 0.62)} strokeWidth={2.4} /> : null}
      {cut ? <CutIcon glyph={cut} size={Math.round(size * 0.74)} /> : null}
    </span>
  );
}

function WornBadge({ slug, size }: { slug: string; size: number }) {
  const design = useDesigns()?.get(slug);
  return design ? <BadgeMark design={design} size={size} /> : null;
}

/** The crown next to the name of someone with Premium: gold, with three pearls and a ruby. */
function PremiumMark({ size }: { size: number }) {
  // Each crown names its own gradient: a shared name would break when the first one is hidden.
  const gold = `crown-${useId()}`;
  return (
    <span className="cos-premium" role="img" aria-label="Преміум" title="Преміум">
      <svg aria-hidden="true" width={size * 1.25} height={size} viewBox="0 0 30 24">
        <defs>
          <linearGradient id={gold} x1="0" y1="0" x2="0.4" y2="1">
            <stop offset="0" stopColor="#ffe9a3" />
            <stop offset="0.45" stopColor="#f5bd3c" />
            <stop offset="1" stopColor="#c07a0c" />
          </linearGradient>
        </defs>
        <g fill={`url(#${gold})`} stroke="#8f5a06" strokeWidth="0.9" strokeLinejoin="round">
          <path d="M3.6 17.5 2.4 7.2l7 4.6L15 3.6l5.6 8.2 7-4.6-1.2 10.3z" />
          <rect x="3.6" y="18.6" width="22.8" height="4" rx="1.4" />
          <circle cx="2.4" cy="6" r="1.8" />
          <circle cx="15" cy="2.6" r="2" />
          <circle cx="27.6" cy="6" r="1.8" />
        </g>
        <path d="m15 11.6 2.3 2.9-2.3 2.6-2.3-2.6z" fill="#d6336c" />
        <path d="M6 14.6 5.4 10.8l3.4 2.2" fill="none" stroke="#fff6d0" strokeLinecap="round" />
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
  return (
    <>
      {slug ? <WornBadge slug={slug} size={size} /> : null}
      {appearance?.['premium'] ? <PremiumMark size={size} /> : null}
    </>
  );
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
