import type { Appearance, Category, Design, Item } from './api';
import type { Preview } from './preview';

/*
 * Ready-made looks: items of the shop that go well together, and the tastes the shop can be sorted by.
 * An outfit names only slugs; an item that is not on sale is simply left out of it.
 */

export type Taste = 'classic' | 'colour' | 'gentle' | 'night' | 'playful';

export const TASTES: [Taste, string][] = [
  ['classic', 'Класика'],
  ['colour', 'Кольорове'],
  ['gentle', 'Ніжне'],
  ['night', 'Темне й сяйливе'],
  ['playful', 'Грайливе'],
];

export interface Outfit {
  id: string;
  name: string;
  about: string;
  taste: Taste;
  slugs: string[];
}

export const OUTFITS: Outfit[] = [
  {
    id: 'quiet-classic',
    name: 'Тиха класика',
    about: 'Пергамент, книжковий шрифт і подвійні лінійки. Безкоштовно.',
    taste: 'classic',
    slugs: ['theme-parchment', 'style-classic', 'font-literata', 'bg-lines', 'paper-sheet'],
  },
  {
    id: 'popart',
    name: 'Попарт',
    about: 'Жовте, червоне, синє та товсті контури.',
    taste: 'colour',
    slugs: [
      'theme-popart',
      'style-comic',
      'font-balsamiq',
      'bg-confetti',
      'paper-lemon',
      'cover-popart',
    ],
  },
  {
    id: 'night-library',
    name: 'Бібліотека вночі',
    about: 'Зелене сукно, золоті рамки й тонка антиква.',
    taste: 'classic',
    slugs: [
      'theme-library',
      'style-gilded',
      'font-cormorant',
      'bg-damask',
      'paper-parchment',
      'cover-binding',
    ],
  },
  {
    id: 'synthwave',
    name: 'Синтвейв',
    about: 'Нічна траса, неонові лінії та широкі літери.',
    taste: 'night',
    slugs: ['theme-synthwave', 'style-neon', 'font-unbounded', 'bg-synthwave', 'paper-blueprint'],
  },
  {
    id: 'candy',
    name: 'Льодяник',
    about: 'Рожеве з бузковим, усе кругле й солодке.',
    taste: 'gentle',
    slugs: ['theme-candy', 'style-soft', 'font-pacifico', 'bg-candy', 'paper-rose', 'cover-candy'],
  },
  {
    id: 'gazette',
    name: 'Ранкова газета',
    about: 'Чорним по білому, з червоною рубрикою.',
    taste: 'classic',
    slugs: ['theme-gazette', 'style-classic', 'font-oswald', 'paper-newsprint'],
  },
  {
    id: 'tropic',
    name: 'Тропіки',
    about: 'Бірюза, гібіскус і картки в акварелі.',
    taste: 'colour',
    slugs: [
      'theme-tropic',
      'style-vivid',
      'font-yeseva',
      'bg-tropic',
      'paper-mint',
      'cover-tropic',
    ],
  },
  {
    id: 'diary',
    name: 'Особистий щоденник',
    about: 'Рукописні рядки, шви й сердечка.',
    taste: 'gentle',
    slugs: ['theme-sakura', 'style-stitched', 'font-caveat', 'bg-hearts', 'paper-notebook'],
  },
  {
    id: 'field',
    name: 'Соняхове поле',
    about: 'Синє небо, жовте поле та вишивка.',
    taste: 'colour',
    slugs: [
      'theme-sunflower',
      'style-stitched',
      'font-ruslan',
      'bg-embroidery',
      'paper-sky',
      'avatar-sunflower',
    ],
  },
  {
    id: 'art-deco',
    name: 'Ар-деко',
    about: 'Павичеві барви, позолота й геометрія двадцятих.',
    taste: 'night',
    slugs: ['theme-peacock', 'style-gilded', 'font-poiret', 'bg-gold', 'paper-night'],
  },
  {
    id: 'eight-bit',
    name: 'Вісім бітів',
    about: 'Піксельні заголовки й тверді тіні старої гри.',
    taste: 'playful',
    slugs: ['theme-midnight', 'style-comic', 'font-pixel', 'bg-grid', 'paper-squared'],
  },
  {
    id: 'poster',
    name: 'Мальована афіша',
    about: 'Цитрусові барви та літери пензликом.',
    taste: 'playful',
    slugs: ['theme-citrus', 'style-comic', 'font-amatic', 'bg-letters', 'paper-lemon'],
  },
  {
    id: 'rushnyk',
    name: 'Рушник',
    about: "Калина, вишитий хрестик і м'які казкові літери.",
    taste: 'classic',
    slugs: [
      'theme-kalyna',
      'style-stitched',
      'font-kurale',
      'bg-embroidery',
      'paper-vellum',
      'cover-kalyna',
    ],
  },
  {
    id: 'reading-room',
    name: 'Читальна зала',
    about: 'Сепія, картки каталогу й шафа з корінцями.',
    taste: 'classic',
    slugs: [
      'theme-sepia',
      'style-index',
      'font-ebgaramond',
      'bg-bookshelf',
      'paper-graph',
      'cover-books',
    ],
  },
  {
    id: 'airmail',
    name: 'Лист здалеку',
    about: "Смугастий конверт, рукописні рядки й пір'їни.",
    taste: 'playful',
    slugs: [
      'theme-frost',
      'style-airmail',
      'font-badscript',
      'bg-quills',
      'paper-telegram',
      'cover-winter',
    ],
  },
  {
    id: 'mavka',
    name: 'Мавчина ніч',
    about: 'Мох, арки й світлячки над галявиною.',
    taste: 'night',
    slugs: ['theme-mavka', 'style-arch', 'font-philosopher', 'bg-fireflies', 'paper-coal'],
  },
  {
    id: 'winter-evening',
    name: 'Зимовий вечір',
    about: 'Кава, нотатки олівцем і сніг за вікном.',
    taste: 'gentle',
    slugs: [
      'theme-coffee',
      'style-soft',
      'font-neucha',
      'bg-winter',
      'paper-kraft',
      'avatar-coffee',
    ],
  },
];

/** Items of a taste that are in none of its outfits. */
const ALSO: Record<Taste, string[]> = {
  classic: [
    ...[
      'theme-manuscript',
      'theme-steppe',
      'style-arch',
      'accent-olive',
      'accent-copper',
      'accent-cherry',
      'font-forum',
      'font-philosopher',
      'paper-vellum',
      'bookplate-quill',
      'bookplate-key',
      'bookplate-crown',
      'bookplate-cat',
      'avatar-books',
      'avatar-deer',
      'frame-pearls',
      'frame-emerald',
    ],
    ...[
      'theme-bordeaux',
      'theme-inkwell',
      'style-airy',
      'accent-ink',
      'accent-plum',
      'accent-gold',
    ],
    ...['font-oldstandard', 'font-lora', 'font-playfair', 'font-marck', 'font-jetbrains'],
    ...['bg-grain', 'bg-dots', 'cover-shelf', 'cover-calm', 'frame-ring', 'frame-double'],
    ...['frame-gold', 'frame-silver', 'avatar-owl'],
  ],
  colour: [
    ...[
      'theme-chornobryvtsi',
      'theme-orchard',
      'accent-sky',
      'accent-meadow',
      'accent-autumn',
      'accent-dusk',
      'bg-leaves',
      'bg-syrup',
      'cover-scales',
      'cover-kalyna',
      'frame-kalyna',
      'bookplate-bird',
      'avatar-maple',
      'avatar-strawberry',
    ],
    ...[
      'accent-sunset',
      'accent-wave',
      'accent-prism',
      'accent-coral',
      'accent-lime',
      'accent-teal',
    ],
    ...['bg-sunset', 'bg-lagoon', 'cover-rays', 'cover-watercolour', 'cover-stripes'],
    ...['frame-rainbow', 'frame-gradient', 'theme-citrus'],
  ],
  gentle: [
    ...[
      'theme-lavender',
      'theme-orchard',
      'theme-frost',
      'bg-heather',
      'bg-snowflakes',
      'paper-lilac',
      'effect-petals',
      'effect-snow',
      'bookplate-leaf',
      'avatar-hedgehog',
      'avatar-panda',
    ],
    ...['theme-rose', 'accent-berry', 'accent-lavender', 'font-nunito', 'font-comfortaa'],
    ...['bg-mist', 'bg-sakura', 'bg-mint', 'cover-petals', 'frame-candy', 'effect-float'],
  ],
  night: [
    ...[
      'theme-garnet',
      'theme-lanterns',
      'theme-observatory',
      'theme-coffee',
      'bg-moons',
      'bg-lighthouse',
      'frame-candle',
      'bookplate-moon',
      'avatar-raccoon',
    ],
    ...['theme-noir', 'theme-abyss', 'theme-ember', 'theme-velvet', 'theme-aurora', 'style-glass'],
    ...[
      'bg-stars',
      'bg-city',
      'bg-aurora',
      'bg-nebula',
      'bg-galaxy',
      'bg-vortex',
      'paper-chalkboard',
    ],
    ...['cover-stars', 'cover-aurora', 'frame-neon', 'frame-aura', 'frame-holo', 'frame-orbit'],
    ...['effect-aurora', 'effect-halo', 'effect-orbit', 'avatar-moon', 'avatar-planet'],
  ],
  playful: [
    ...[
      'font-lobster',
      'font-neucha',
      'paper-herbarium',
      'effect-ripple',
      'bookplate-compass',
      'bookplate-cat',
      'avatar-frog',
      'avatar-bee',
      'avatar-turtle',
      'avatar-cactus',
    ],
    ...[
      'font-russo',
      'font-balsamiq',
      'bg-confetti',
      'avatar-cat',
      'avatar-wolf',
      'avatar-mushroom',
    ],
    ...['avatar-whale', 'frame-dashed', 'effect-sparkle', 'effect-pulse', 'cover-popart'],
  ],
};

export function suits(taste: Taste, slug: string): boolean {
  return (
    ALSO[taste].includes(slug) ||
    OUTFITS.some((outfit) => outfit.taste === taste && outfit.slugs.includes(slug))
  );
}

export function piecesOf(outfit: Outfit, items: Item[]): Item[] {
  return outfit.slugs.flatMap((slug) => items.find((item) => item.slug === slug) ?? []);
}

/** What decides how the page looks. An outfit replaces all of it, or old pieces would show through. */
const WHOLE: Category[] = ['theme', 'accent', 'font', 'style', 'background', 'paper'];

export function outfitPreview(pieces: Design[]): Preview {
  const preview: Preview = Object.fromEntries(WHOLE.map((category) => [category, null]));
  for (const piece of pieces) preview[piece.category] = piece;
  return preview;
}

export function wears(worn: Appearance, pieces: Design[]): boolean {
  return pieces.length > 0 && pieces.every((piece) => worn[piece.category] === piece.slug);
}
