import {
  AtSign,
  ChartColumn,
  Crown,
  Flag,
  FolderTree,
  Gavel,
  HeartHandshake,
  History,
  LayoutDashboard,
  Lightbulb,
  type LucideIcon,
  Medal,
  MessageSquareText,
  NotebookText,
  Server,
  Snowflake,
  Star,
  Store,
  Users,
} from 'lucide-react';

import type { components } from '@/shared/api/schema';

export type Permission = components['schemas']['Permission'];

export interface AdminSection {
  to: string;
  label: string;
  /** What is done there, in a sentence: shown under the page's title. */
  lead: string;
  icon: LucideIcon;
  permission: Permission;
  /** An older page with an address and a title of its own, shown inside the same frame. */
  own?: boolean;
}

/** The menu of the administration, by what a person comes to do. The API checks the same permissions. */
export const ADMIN_GROUPS: { title: string; sections: AdminSection[] }[] = [
  {
    title: 'Головне',
    sections: [
      {
        to: '/admin',
        label: 'Огляд',
        lead: 'Що чекає на рішення, куди перейти і як живе сайт.',
        icon: LayoutDashboard,
        permission: 'analytics.view',
      },
      {
        to: '/admin/analytics',
        label: 'Аналітика',
        lead: 'Докладні числа за обраний період. Почни з теми, яка цікавить.',
        icon: ChartColumn,
        permission: 'analytics.view',
      },
    ],
  },
  {
    title: 'Люди',
    sections: [
      {
        to: '/admin/users',
        label: 'Користувачі',
        lead: 'Знайди людину й натисни на неї, щоб змінити ролі, заблокувати чи обмежити публікації.',
        icon: Users,
        permission: 'user.view',
      },
      {
        to: '/admin/organizers',
        label: 'Організатори та судді',
        lead: 'Хто може проводити й судити конкурси. Нові заявки чекають на твоє рішення.',
        icon: Gavel,
        permission: 'organizers.manage',
      },
    ],
  },
  {
    title: 'Вміст',
    sections: [
      {
        to: '/admin/showcase',
        label: 'Головна сторінка',
        lead: 'Твір дня, твір тижня й визнані твори: хто попереду, чому, і як це змінити.',
        icon: Star,
        permission: 'work.feature',
      },
      {
        to: '/admin/works',
        label: 'Твори',
        lead: 'Натисни на твір, щоб прочитати його, приховати, повернути чи змінити категорію.',
        icon: NotebookText,
        permission: 'work.edit_any',
      },
      {
        to: '/admin/comments',
        label: 'Коментарі',
        lead: 'Публічні дописи й коментарі. Приватні повідомлення й чати сюди не потрапляють.',
        icon: MessageSquareText,
        permission: 'comment.moderate',
      },
      {
        to: '/admin/socials',
        label: 'Соцмережі',
        lead: 'Посилання на сторінці «Де нас шукати». Порожнє поле означає, що мережу не показано.',
        icon: AtSign,
        permission: 'socials.manage',
      },
      {
        to: '/admin/decor',
        label: 'Оформлення',
        lead: 'Сезонні прикраси, які бачать усі: сніг і гірлянда. Вмикаються й вимикаються тут.',
        icon: Snowflake,
        permission: 'decor.manage',
      },
      {
        to: '/admin/categories',
        label: 'Категорії',
        lead: 'Рубрики, за якими читачі знаходять твори.',
        icon: FolderTree,
        permission: 'taxonomy.manage',
      },
    ],
  },
  {
    title: 'Звернення',
    sections: [
      {
        to: '/admin/complaints',
        label: 'Скарги',
        lead: 'Хто й на що скаржиться. Прочитай, за потреби приховай і дай відповідь.',
        icon: Flag,
        permission: 'complaint.review',
      },
      {
        to: '/admin/suggestions',
        label: 'Пропозиції',
        lead: 'Ідеї та побажання людей. Стан і відповідь бачить автор.',
        icon: Lightbulb,
        permission: 'suggestion.review',
      },
      {
        to: '/admin/support',
        label: 'Сторінка «Підтримати»',
        lead: 'Заголовок, текст і способи підтримки, які бачать читачі.',
        icon: HeartHandshake,
        permission: 'support.manage',
      },
    ],
  },
  {
    title: 'Заохочення',
    sections: [
      {
        to: '/honours-admin',
        label: 'Відзнаки',
        lead: 'Досягнення, нагороди, титули та сертифікати.',
        icon: Medal,
        permission: 'honours.manage',
        own: true,
      },
      {
        to: '/admin/premium',
        label: 'Преміум',
        lead: 'Хто купує преміум знову й знову, і в кого він скоро згасне.',
        icon: Crown,
        permission: 'economy.manage',
      },
      {
        to: '/economy',
        label: 'Економіка',
        lead: 'Товари магазину, баланси людей та журнал операцій.',
        icon: Store,
        permission: 'economy.manage',
        own: true,
      },
    ],
  },
  {
    title: 'Службове',
    sections: [
      {
        to: '/admin/audit',
        label: 'Журнал дій',
        lead: 'Хто, що й коли змінив. Записи не можна ні виправити, ні видалити.',
        icon: History,
        permission: 'audit.view',
      },
      {
        to: '/admin/system',
        label: 'Система',
        lead: 'Чи працюють база, Redis і фонові завдання.',
        icon: Server,
        permission: 'jobs.manage',
      },
    ],
  },
];

export const ADMIN_SECTIONS: AdminSection[] = ADMIN_GROUPS.flatMap((group) => group.sections);

/** The most common errands, named by the result. They open the overview. */
export const ADMIN_TASKS: {
  to: string;
  title: string;
  text: string;
  icon: LucideIcon;
  permission: Permission;
}[] = [
  {
    to: '/admin/users',
    title: 'Знайти користувача',
    text: 'Змінити ролі, заблокувати чи обмежити публікації',
    icon: Users,
    permission: 'user.view',
  },
  {
    to: '/admin/comments',
    title: 'Перевірити коментарі',
    text: 'Прочитати нові дописи й приховати зайве',
    icon: MessageSquareText,
    permission: 'comment.moderate',
  },
  {
    to: '/admin/complaints',
    title: 'Розглянути скарги',
    text: 'Дописи, твори й профілі, на які поскаржились',
    icon: Flag,
    permission: 'complaint.review',
  },
  {
    to: '/admin/works',
    title: 'Переглянути твори',
    text: 'Приховати, повернути чи змінити категорію',
    icon: NotebookText,
    permission: 'work.edit_any',
  },
  {
    to: '/admin/organizers',
    title: 'Розглянути заявки',
    text: 'Організатори та судді конкурсів',
    icon: Gavel,
    permission: 'organizers.manage',
  },
  {
    to: '/honours-admin',
    title: 'Відзначити автора',
    text: 'Нагорода, титул або сертифікат',
    icon: Medal,
    permission: 'honours.manage',
  },
  {
    to: '/economy',
    title: 'Керувати магазином',
    text: 'Товари, ціни та Іскорки людей',
    icon: Store,
    permission: 'economy.manage',
  },
];

/** Any of these opens the administration from the site's menu. */
export const ADMIN_PERMISSIONS: Permission[] = [
  ...new Set(ADMIN_SECTIONS.filter((section) => !section.own).map((section) => section.permission)),
];
