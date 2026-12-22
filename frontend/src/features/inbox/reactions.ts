import { BookOpen, Flame, Heart, Laugh, ThumbsUp } from 'lucide-react';
import { type ComponentType, createElement } from 'react';

import { POETIC_REACTIONS } from '@/features/reactions/kinds';
import { PoeticIcon } from '@/features/reactions/PoeticIcon';

import type { components } from '@/shared/api/schema';

export type ReactionKind = components['schemas']['MessageReactionKind'];

type Icon = ComponentType<{ size?: number; 'aria-hidden'?: 'true' }>;

/** The reactions of every chat on the site. */
export const REACTIONS: { kind: ReactionKind; label: string; Icon: Icon }[] = [
  { kind: 'like', label: 'Подобається', Icon: Heart },
  { kind: 'fire', label: 'Вогонь', Icon: Flame },
  { kind: 'laugh', label: 'Смішно', Icon: Laugh },
  { kind: 'bravo', label: 'Браво', Icon: ThumbsUp },
  { kind: 'book', label: 'До читання', Icon: BookOpen },
  ...POETIC_REACTIONS.map(({ kind, label }) => ({
    kind,
    label,
    Icon: ({ size }: { size?: number }) =>
      createElement(PoeticIcon, size ? { kind, size } : { kind }),
  })),
];
