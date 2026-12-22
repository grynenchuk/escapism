import type { Category, Item } from '@/features/economy/api';

export const CATEGORIES: [Category, string][] = [
  ['theme', 'Теми'],
  ['accent', 'Кольори'],
  ['font', 'Шрифти'],
  ['background', 'Фони'],
  ['avatar', 'Аватарки'],
  ['frame', 'Рамки'],
  ['cover', 'Обкладинки'],
  ['effect', 'Ефекти'],
  ['paper', 'Папір'],
];

export const TAGS: Record<Item['access'], string> = {
  free: 'Безкоштовно',
  paid: 'За Іскорки',
  exclusive: 'Ексклюзив',
  premium: 'Преміум',
};

export const RARITY: Record<Item['rarity'], string> = {
  common: 'Звичайний',
  rare: 'Рідкісний',
  epic: 'Епічний',
  legendary: 'Легендарний',
  mythic: 'Міфічний',
};

/** From the most common to the rarest, for filters and sorting. */
export const RARITY_ORDER: Item['rarity'][] = ['common', 'rare', 'epic', 'legendary', 'mythic'];

export const RARITY_PLURAL: Record<Item['rarity'], string> = {
  common: 'Звичайні',
  rare: 'Рідкісні',
  epic: 'Епічні',
  legendary: 'Легендарні',
  mythic: 'Міфічні',
};
