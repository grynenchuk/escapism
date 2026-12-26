import {
  Book,
  CalendarDays,
  Crown,
  Feather,
  Flame,
  Library,
  type LucideIcon,
  Scroll,
  Star,
  Trophy,
  Users,
} from 'lucide-react';

import type { Achievement, Award } from './types';

export const ICONS: Record<string, LucideIcon> = {
  feather: Feather,
  book: Book,
  scroll: Scroll,
  library: Library,
  flame: Flame,
  trophy: Trophy,
  users: Users,
  calendar: CalendarDays,
  star: Star,
  crown: Crown,
};

export const RARITY: Record<Achievement['rarity'], string> = {
  common: 'Звичайне',
  uncommon: 'Незвичайне',
  rare: 'Рідкісне',
  epic: 'Епічне',
  legendary: 'Легендарне',
};

/** Unknown categories, added by an administrator, are shown by their own name. */
export const CATEGORIES: Record<string, string> = {
  creativity: 'Творча активність',
  words: 'Кількість написаного',
  poetry: 'Поезія',
  prose: 'Проза',
  regularity: 'Регулярність',
  reading: 'Читання й відгуки',
  judging: 'Суддівство',
  recognition: 'Визнання читачів',
  community: 'Участь у спільноті',
  journey: 'Розвиток автора',
};

export const AWARD_KINDS: Record<Award['kind'], string> = {
  place: 'Призове місце',
  finalist: 'Фіналіст',
  participant: 'Участь',
  jury: 'Відзнака журі',
  audience: 'Симпатії читачів',
  debut: 'Дебют',
  discovery: 'Відкриття',
  contribution: 'Внесок у спільноту',
  laureate: 'Лауреат премії',
};

export const RARITY_MEANINGS: Record<Achievement['rarity'], string> = {
  common: 'Перші кроки, доступні кожному.',
  uncommon: 'Потребує помітної наполегливості.',
  rare: 'Є в небагатьох: за ним великий доробок.',
  epic: 'Кілька великих умов водночас.',
  legendary: 'Праця років. Таких авторів одиниці.',
};

export const AWARD_MEANINGS: Record<Award['kind'], string> = {
  place: 'Один із трьох найкращих текстів конкурсу.',
  finalist: 'Текст дійшов до фіналу конкурсу.',
  participant: 'Памʼять про участь у конкурсі.',
  jury: 'Окрема відзнака за те, що вразило журі.',
  audience: 'Вибір читачів.',
  debut: 'Найпомітніший перший крок нового автора.',
  discovery: 'Новий голос, на який варто зважити.',
  contribution: 'Подяка за те, що зроблено для інших.',
  laureate: 'Премія за значні літературні здобутки.',
};

export const day = (value: string) =>
  new Date(value).toLocaleDateString('uk-UA', { day: 'numeric', month: 'long', year: 'numeric' });

/** How rare it really is, by those who hold it. */
export const holders = (share: number) =>
  share > 0 ? `Є у ${share.toLocaleString('uk-UA')}% користувачів` : null;

export const number = (value: number) => value.toLocaleString('uk-UA');
