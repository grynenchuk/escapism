import {
  Award,
  ChartColumn,
  Crown,
  Drama,
  Gamepad2,
  type LucideIcon,
  Map as MapIcon,
  NotebookPen,
  Swords,
  Trophy,
} from 'lucide-react';

/** The doors of the writer's workshop: listed in the studio and at the top of each tool. */
export const AUTHOR_TOOLS: { icon: LucideIcon; title: string; text: string; to: string }[] = [
  {
    icon: Drama,
    title: 'Персонажі',
    text: 'Картки героїв, зв’язки й характери',
    to: '/author/characters',
  },
  {
    icon: MapIcon,
    title: 'Сюжетна карта',
    text: 'План книжки гілками й вузлами',
    to: '/author/plot',
  },
  {
    icon: NotebookPen,
    title: 'Нотатник',
    text: 'Ідеї, цитати й уривки під рукою',
    to: '/author/notes',
  },
  {
    icon: Gamepad2,
    title: 'Симулятор письменника',
    text: 'Гра про творче життя',
    to: '/author/simulator',
  },
  {
    icon: ChartColumn,
    title: 'Статистика',
    text: 'Перегляди й вподобайки твоїх публікацій',
    to: '/author/statistics',
  },
  {
    icon: Crown,
    title: 'Автор тижня',
    text: 'Як ним стати і твої бали за тиждень',
    to: '/author/week',
  },
  { icon: Award, title: 'Досягнення', text: 'Нагороди за серії й перші кроки', to: '/rewards' },
  { icon: Trophy, title: 'Конкурси', text: 'Змагайся текстами з іншими авторами', to: '/contests' },
  { icon: Swords, title: 'Дуелі', text: 'Двобої текстами, теми тижня й рейтинг', to: '/duels' },
];
