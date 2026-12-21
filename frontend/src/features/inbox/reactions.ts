import { BookOpen, Flame, Heart, Laugh, type LucideIcon, ThumbsUp } from 'lucide-react';

import type { components } from '@/shared/api/schema';

export type ReactionKind = components['schemas']['MessageReactionKind'];

/** The five reactions of every chat on the site. */
export const REACTIONS: { kind: ReactionKind; label: string; Icon: LucideIcon }[] = [
  { kind: 'like', label: 'Подобається', Icon: Heart },
  { kind: 'fire', label: 'Вогонь', Icon: Flame },
  { kind: 'laugh', label: 'Смішно', Icon: Laugh },
  { kind: 'bravo', label: 'Браво', Icon: ThumbsUp },
  { kind: 'book', label: 'До читання', Icon: BookOpen },
];
