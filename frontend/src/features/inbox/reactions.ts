import { type ComponentType, createElement } from 'react';

import { BOUGHT_REACTIONS, POETIC_REACTIONS } from '@/features/reactions/kinds';
import { type EverydayKind, PoeticIcon, type PoeticKind } from '@/features/reactions/PoeticIcon';

import type { components } from '@/shared/api/schema';

export type ReactionKind = components['schemas']['MessageReactionKind'];

type Icon = ComponentType<{ size?: number; 'aria-hidden'?: 'true' }>;

const drawn = (kind: PoeticKind | EverydayKind): Icon =>
  function ReactionIcon({ size }) {
    return createElement(PoeticIcon, size ? { kind, size } : { kind });
  };

/** The reactions of every chat on the site. */
export const REACTIONS: { kind: ReactionKind; label: string; Icon: Icon }[] = [
  { kind: 'like', label: 'Подобається', Icon: drawn('heart') },
  { kind: 'fire', label: 'Вогонь', Icon: drawn('fire') },
  { kind: 'laugh', label: 'Смішно', Icon: drawn('laugh') },
  { kind: 'bravo', label: 'Браво', Icon: drawn('thumb') },
  { kind: 'book', label: 'До читання', Icon: drawn('book') },
  ...[...POETIC_REACTIONS, ...BOUGHT_REACTIONS].map(({ kind, label }) => ({
    kind,
    label,
    Icon: drawn(kind),
  })),
];
