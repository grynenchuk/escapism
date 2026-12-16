import type { Category, Item } from '@/features/economy/api';

export const CATEGORIES: [Category, string][] = [
  ['theme', 'Теми'],
  ['accent', 'Кольори'],
  ['font', 'Шрифти'],
  ['background', 'Фони'],
  ['badge', 'Значки'],
  ['frame', 'Рамки'],
  ['icon', 'Іконки'],
  ['cover', 'Обкладинки'],
  ['effect', 'Ефекти'],
];

export const TAGS: Record<Item['access'], string> = {
  free: 'Безкоштовно',
  paid: 'Преміум',
  exclusive: 'Ексклюзив',
};

export const RARITY: Record<Item['rarity'], string> = {
  common: 'Звичайний',
  rare: 'Рідкісний',
  legendary: 'Легендарний',
};
