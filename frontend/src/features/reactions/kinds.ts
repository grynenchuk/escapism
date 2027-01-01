import type { PoeticKind } from './PoeticIcon';

/** The animated reactions, the same in posts and in chats. */
export const POETIC_REACTIONS: { kind: PoeticKind; label: string }[] = [
  { kind: 'dandelion', label: 'Ніжно' },
  { kind: 'candle', label: 'Шаную' },
  { kind: 'moon', label: 'Замислило' },
  { kind: 'ripple', label: 'Зачепило' },
  { kind: 'feather', label: 'Надихає' },
  { kind: 'jester', label: 'Дотепно' },
  { kind: 'cup', label: 'Затишно' },
  { kind: 'leaf', label: 'Щемить' },
  { kind: 'lighthouse', label: 'Дає надію' },
  { kind: 'hourglass', label: 'Треба обдумати' },
  { kind: 'comet', label: 'Мрійливо' },
  { kind: 'mask', label: 'Іронічно' },
  { kind: 'plane', label: 'Легко' },
  { kind: 'key', label: 'Відкриття' },
  { kind: 'sprout', label: 'Росте' },
  { kind: 'umbrella', label: 'Я поруч' },
  { kind: 'hug', label: 'Обіймаю' },
  { kind: 'clap', label: 'Оплески' },
  { kind: 'kiss', label: 'Цілую' },
  { kind: 'cry', label: 'Плачу' },
  { kind: 'think', label: 'Хм, цікаво' },
  { kind: 'party', label: 'Свято' },
  { kind: 'shy', label: 'Ніяково' },
  { kind: 'sleepy', label: 'Засинаю' },
];

/** Reactions sold for Sparks; the price is the server's. */
export const BOUGHT_REACTIONS: { kind: PoeticKind; label: string }[] = [
  { kind: 'rose', label: 'Троянда' },
  { kind: 'raven', label: 'Крук' },
  { kind: 'butterfly', label: 'Метелик' },
  { kind: 'lantern', label: 'Ліхтарик' },
  { kind: 'crystal', label: 'Кришталь' },
  { kind: 'phoenix', label: 'Фенікс' },
  { kind: 'cat', label: 'Котик' },
  { kind: 'owl', label: 'Сова' },
  { kind: 'snowman', label: 'Сніговик' },
  { kind: 'bear', label: 'Ведмежі обійми' },
  { kind: 'fireworks', label: 'Салют' },
  { kind: 'dragon', label: 'Дракон' },
];
