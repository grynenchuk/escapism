import './cosmetics.css';

import type { CSSProperties } from 'react';

import { type Appearance, type Design, useDesigns } from './api';
import { ICONS } from './icons';

/* How worn items look. Used next to names everywhere, and by the shop's previews. */

interface BadgeValue {
  icon: string;
  shape: string;
  colours: string[];
  shine?: boolean;
}

export function BadgeMark({ design, size = 16 }: { design: Design; size?: number }) {
  const value = design.value as unknown as BadgeValue;
  const Icon = ICONS[value.icon];
  const [one = '#7b869c', two = one] = value.colours;
  return (
    <span
      className={`cos-badge is-${value.shape} ${value.shine ? 'is-shiny' : ''}`}
      style={{ '--one': one, '--two': two, '--size': `${String(size)}px` } as CSSProperties}
      // A decoration bought with Sparks, not a mark of a verified identity.
      role="img"
      aria-label={`Значок «${design.name}»`}
      title={`Значок «${design.name}»`}
    >
      {Icon ? <Icon aria-hidden="true" size={Math.round(size * 0.62)} strokeWidth={2.4} /> : null}
    </span>
  );
}

function WornBadge({ slug, size }: { slug: string; size: number }) {
  const design = useDesigns()?.get(slug);
  return design ? <BadgeMark design={design} size={size} /> : null;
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
  return slug ? <WornBadge slug={slug} size={size} /> : null;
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
  const effect = find('effect')?.value as { effect: string } | undefined;
  const [one = 'transparent', two = one, three = one] = frame?.colours ?? [];
  const classes = [
    frame ? `cos-frame is-${frame.style}` : '',
    effect ? `cos-effect is-${effect.effect}` : '',
  ];
  return {
    className: classes.filter(Boolean).join(' '),
    style: (frame
      ? { '--frame-1': one, '--frame-2': two, '--frame-3': three }
      : {}) as CSSProperties,
    Icon: icon ? ICONS[icon.icon] : undefined,
  };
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
  };
  return { background: patterns[value.pattern] ?? base };
}
