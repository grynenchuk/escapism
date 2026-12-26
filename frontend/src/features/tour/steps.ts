import type { Me } from '@/features/auth/session';
import { allowedFor, NAVIGATION } from '@/features/shell/navigation';

export interface TourStep {
  id: string;
  /** The page the step is about; the tour opens it. */
  path: string;
  /** What to light up: the first visible match. Without one the tip stands in the middle. */
  find?: string;
  title: string;
  text: string;
  /** The person does it themself: pressing the lit element also leads on. */
  act?: string;
}

/** The section's link in whichever menu is on screen: the rail, or the tab bar on a phone. */
const section = (path: string) =>
  ['.feed-rail', '.feed-tabs']
    .flatMap((menu) => [`${menu} a[href="${path}"]`, `${menu} a[href^="${path}#"]`])
    .join(', ');

const writes = (me: Me) => {
  const item = NAVIGATION.find(({ id }) => id === 'write');
  return item ? allowedFor(me)(item) : false;
};

/** The way through the site. Those who cannot publish yet are told how to begin. */
export function stepsFor(me: Me): TourStep[] {
  return [
    {
      id: 'home',
      path: '/reader',
      find: '.rh-doors',
      title: 'Це твоя головна',
      text: 'Звідси починається кожен день: твір дня, новинки, події та швидкі двері до всього важливого.',
    },
    {
      id: 'to-read',
      path: '/reader',
      find: section('/read'),
      title: 'Ходімо читати',
      text: 'Тут живуть усі твори спільноти: поезія, проза, драма.',
      act: 'Натисни «Читати»',
    },
    {
      id: 'search',
      path: '/read',
      find: '#content .search-field',
      title: 'Знайди своє',
      text: 'Шукай за назвою чи автором або обирай рубрику. У кожному творі можна поставити серце, зберегти його на полицю й написати відгук.',
    },
    ...(writes(me)
      ? [
          {
            id: 'to-write',
            path: '/read',
            find: section('/author'),
            title: 'А тепер твоя сторінка',
            text: 'Маєш що сказати? Кабінет автора зберігає чернетки, поки ти не будеш готовий(-а) показати.',
            act: 'Натисни «Писати»',
          },
          {
            id: 'write',
            path: '/author',
            find: '.studio-title-row',
            title: 'Один рядок, і твір почато',
            text: 'Обери форму, дай назву й пиши. Немає ідей? Підкажемо першу тему просто тут.',
          },
        ]
      : []),
    {
      id: 'events',
      path: '/events',
      find: '#content .segmented',
      title: 'Події, конкурси й дуелі',
      text: 'Читання, майстерні та зустрічі. Угорі зʼявляється подія дня чи тижня, а поруч у меню чекають конкурси й дуелі.',
    },
    {
      id: 'sparks',
      path: '/events',
      find: '.eco-chip',
      title: 'Іскорки',
      text: 'Місцева валюта. Їх дають за читання, твори, відгуки та щоденний візит, а витратити можна в магазині на теми, рамки й інші речі.',
    },
    {
      id: 'achievements',
      path: '/achievements',
      find: '.hn-hero',
      title: 'Твої досягнення',
      text: 'Кожен крок лишає слід. Сторінка підкаже, що зовсім близько, і скільки Іскорок за це буде.',
    },
    {
      id: 'menu',
      path: '/achievements',
      find: '.shell-me',
      title: 'Твій простір',
      text: `Профіль, гаманець, оформлення й налаштування. ${writes(me) ? '' : 'Відкрий профіль у налаштуваннях, щоб публікувати власні твори. '}Цю екскурсію теж можна пройти звідси ще раз.`,
    },
    {
      id: 'end',
      path: '/reader',
      title: 'Тепер усе це твоє',
      text: 'Ти знаєш, де що лежить. З чого почнеш?',
    },
  ];
}
