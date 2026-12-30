import type { Story, StoryPlace, StoryText } from './api';

export const FONTS: readonly (readonly [StoryText['font'], string])[] = [
  ['classic', 'Класика'],
  ['script', 'Рукопис'],
  ['verse', 'Поезія'],
  ['book', 'Книжковий'],
  ['modern', 'Сучасний'],
  ['typewriter', 'Машинка'],
  ['headline', 'Афіша'],
];

export const COLORS = [
  ['#ffffff', 'Білий'],
  ['#fff3d6', 'Пергамент'],
  ['#ffd166', 'Золотий'],
  ['#ffb27a', 'Абрикосовий'],
  ['#ff8fa3', 'Рожевий'],
  ['#e0526e', 'Вишневий'],
  ['#c8a8ff', 'Бузковий'],
  ['#8ecae6', 'Блакитний'],
  ['#b7e4c7', 'М’ятний'],
  ['#111111', 'Чорний'],
] as const;

export const BACKGROUNDS = [
  ['plum', 'Слива'],
  ['night', 'Ніч'],
  ['ink', 'Чорнило'],
  ['sea', 'Море'],
  ['moss', 'Мох'],
  ['dawn', 'Світанок'],
  ['sun', 'Захід'],
  ['rose', 'Троянда'],
] as const;

/** Sold in the shop for Sparks, each as `story-<part>-<look>`; the rest is free. */
export const SPECIAL_FONTS: readonly (readonly [StoryText['font'], string])[] = [
  ['letter', 'Лист'],
  ['poster', 'Афіша кав’ярні'],
  ['tale', 'Казка'],
];
export const SPECIAL_BACKGROUNDS: readonly (readonly [Story['background'], string])[] = [
  ['manuscript', 'Рукопис'],
  ['starry', 'Зорі'],
  ['aurora', 'Сяйво'],
  ['velvet', 'Оксамит'],
];
export const FRAMES: readonly (readonly [Exclude<Story['frame'], ''>, string])[] = [
  ['gold', 'Золото'],
  ['laurel', 'Лаври'],
  ['stamp', 'Марка'],
  ['corners', 'Альбом'],
  ['pearls', 'Перлини'],
  ['lace', 'Мереживо'],
  ['arch', 'Вікно'],
  ['deco', 'Ар-деко'],
  ['vine', 'Лоза'],
  ['moon', 'Місяць'],
  ['frost', 'Іній'],
  ['silk', 'Шовк'],
];

/** A card stands a little above the middle: under it there is room for a word of one's own. */
export const CARD: StoryPlace = { x: 50, y: 44, scale: 1, angle: 0 };

/** What the server takes: see StoryText in backend/app/modules/stories/schemas.py. */
export const MOST_TEXTS = 8;
export const SMALLEST = 0.4;
export const LARGEST = 4;

export const NEW_TEXT: StoryText = {
  text: '',
  x: 50,
  y: 50,
  size: 'medium',
  scale: 1.3,
  angle: 0,
  color: '#ffffff',
  plate: false,
  font: 'classic',
  align: 'center',
};

const within = (value: number, least: number, most: number) =>
  Math.min(most, Math.max(least, value));
/** Whole per cents are steps of several pixels, and a text would jerk. */
const tenth = (value: number) => Math.round(value * 10) / 10;

export const place = (value: number) => tenth(within(value, 0, 100));
export const stretch = (value: number) => Math.round(within(value, SMALLEST, LARGEST) * 100) / 100;

/** Any turn as the nearest one between -180 and 180; almost straight is straight. */
export function turn(degrees: number) {
  const angle = ((((degrees + 180) % 360) + 360) % 360) - 180;
  return Math.abs(angle) < 4 ? 0 : tenth(angle);
}

/** Dark letters need a light plate under them. */
export function isDark(color: string) {
  const part = (from: number) => parseInt(color.slice(from, from + 2), 16);
  return part(1) * 0.299 + part(3) * 0.587 + part(5) * 0.114 < 110;
}

/** The look of a text, the same while it is written and once it stands on the story. */
export const lookOf = (item: StoryText) =>
  `is-${item.size} is-font-${item.font} is-${item.align} ${
    item.plate ? `has-plate ${isDark(item.color) ? 'is-dark' : ''}` : ''
  }`;
