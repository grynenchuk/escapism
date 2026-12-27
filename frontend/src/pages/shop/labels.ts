import type { Category, Item } from '@/features/economy/api';

export const CATEGORIES: [Category, string][] = [
  ['theme', 'Теми'],
  ['accent', 'Кольори'],
  ['font', 'Шрифти'],
  ['style', 'Стилі'],
  ['background', 'Фони'],
  ['avatar', 'Аватарки'],
  ['frame', 'Рамки'],
  ['badge', 'Значки'],
  ['cover', 'Обкладинки'],
  ['effect', 'Ефекти'],
  ['paper', 'Папір'],
  ['bookplate', 'Екслібриси'],
];

/** What on the site an item of each category changes, said on its card. */
export const CHANGES: Partial<Record<Category, string>> = {
  theme: 'усі кольори сайту',
  accent: 'кнопки, посилання й виділення',
  font: 'заголовки, меню й тексти творів',
  style: 'кути, лінії, тіні й кнопки',
  background: 'тло довкола сторінок',
  avatar: 'твій малюнок для всіх',
  frame: 'рамку твого аватара для всіх',
  badge: 'значок біля твого імені для всіх',
  cover: 'шапку твого профілю для всіх',
  effect: 'рух довкола аватара для всіх',
  paper: 'аркуш, на якому ти пишеш',
  bookplate: 'твій книжковий знак у профілі для всіх',
};

/** No longer sold: listed only for those who have something there. */
export const CLOSED: Category = 'badge';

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
