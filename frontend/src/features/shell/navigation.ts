import {
  AtSign,
  Award,
  Bell,
  BookOpen,
  CalendarDays,
  Crown,
  Feather,
  FerrisWheel,
  ScrollText,
  Mail,
  Gavel,
  Flag,
  Gift,
  Hash,
  History,
  HeartHandshake,
  Home,
  Library,
  Lightbulb,
  ListOrdered,
  Medal,
  type LucideIcon,
  MessageCircle,
  MessagesSquare,
  Settings,
  Shield,
  Shirt,
  Telescope,
  Store,
  Swords,
  Trophy,
  UserPlus,
  UserRound,
  Users,
  Wallet,
} from 'lucide-react';

import { ADMIN_PERMISSIONS } from '@/features/admin/sections';
import type { Me } from '@/features/auth/session';
import type { components } from '@/shared/api/schema';

/*
 * The one map of the product. Every menu (the desktop rail, the phone tab bar, the "Ще" sheet, the
 * guest header) is built from this list, so a section is added, renamed or hidden in one place.
 */

type Permission = components['schemas']['Permission'];

export type NavGroup =
  /** Everyday sections: on the rail and in the phone tab bar. */
  | 'primary'
  /** Role workspaces: grouped on the rail, in the "Ще" sheet on phones. */
  | 'workspace'
  /** Reaching the people behind the site: under the sections on the rail and in the menu. */
  | 'help'
  /** The person's own things: profile and settings. */
  | 'personal';

/** The titled parts of the everyday sections, in the order they are shown. */
export const SECTIONS = [
  { id: 'reading', title: 'Для читання' },
  { id: 'community', title: 'Спільнота' },
  { id: 'leisure', title: 'Дозвілля й магазин' },
] as const;

export type SectionId = (typeof SECTIONS)[number]['id'];

export interface NavItem {
  id: string;
  to: string;
  label: string;
  icon: LucideIcon;
  group: NavGroup;
  /** The titled part it belongs to; without one it stays at the top, always in sight. */
  section?: SectionId;
  /** Shown only to people who have it. */
  permission?: Permission;
  /** Shown to people who have at least one of these. */
  anyOf?: Permission[];
  /** Also active on these paths (whole segments), e.g. a work page belongs to "Читати". */
  also?: string[];
  /** Exact match only: "/reader" is not active on "/reader/anything". */
  exact?: boolean;
  /** Gets a place in the phone tab bar, in this order. */
  tab?: number;
  /** A shorter name for the phone tab bar. */
  tabLabel?: string;
  /** Raised, accented tab: the main creative action. */
  accent?: boolean;
  /** Visible to visitors in the public header. */
  public?: boolean;
  /** The address for this person, when it depends on who they are (their own profile). */
  toFor?: (me: Me) => string;
}

export const NAVIGATION: NavItem[] = [
  {
    id: 'home',
    to: '/reader',
    label: 'Головна',
    icon: Home,
    group: 'primary',
    tab: 1,
    exact: true,
  },
  {
    id: 'read',
    to: '/read',
    label: 'Читати',
    icon: BookOpen,
    group: 'primary',
    tab: 2,
    also: ['/works', '/authors'],
    public: true,
  },
  {
    id: 'write',
    to: '/author',
    label: 'Писати',
    icon: Feather,
    group: 'primary',
    tab: 3,
    // Everyone sees it: whoever has no page of their own yet is told there how to begin.
    accent: true,
  },
  {
    id: 'duels',
    to: '/duels',
    label: 'Дуелі',
    icon: Swords,
    group: 'primary',
    tab: 4,
  },
  {
    id: 'messages',
    to: '/messages',
    label: 'Повідомлення',
    // On a phone the general chat is reached through the same place.
    tabLabel: 'Чати',
    icon: MessageCircle,
    group: 'primary',
    tab: 5,
  },
  {
    id: 'chat',
    to: '/chat',
    label: 'Загальний чат',
    icon: Hash,
    group: 'primary',
  },
  {
    id: 'notifications',
    to: '/notifications',
    label: 'Сповіщення',
    icon: Bell,
    group: 'primary',
  },
  {
    id: 'shelf',
    to: '/shelf',
    label: 'Моя полиця',
    icon: Library,
    group: 'primary',
    section: 'reading',
  },
  {
    id: 'activity',
    to: '/activity',
    label: 'Моя активність',
    icon: History,
    group: 'primary',
    section: 'reading',
  },
  {
    id: 'discover',
    to: '/discover',
    label: 'Літературний тіндер',
    icon: Telescope,
    group: 'primary',
    section: 'reading',
  },
  {
    id: 'top-authors',
    to: '/top-authors',
    label: 'Топ 100 авторів',
    icon: ListOrdered,
    group: 'primary',
    section: 'reading',
  },
  {
    id: 'discussions',
    to: '/discussions',
    label: 'Обговорення',
    icon: MessagesSquare,
    group: 'primary',
    section: 'community',
    also: ['/posts'],
  },
  {
    id: 'community',
    to: '/community',
    label: 'Спільнота',
    icon: Users,
    group: 'primary',
    section: 'community',
    also: ['/communities'],
  },
  {
    id: 'people',
    to: '/people',
    label: 'Люди',
    icon: UserPlus,
    group: 'primary',
    section: 'community',
  },
  {
    id: 'events',
    to: '/events',
    label: 'Події',
    icon: CalendarDays,
    group: 'primary',
    section: 'community',
  },
  {
    id: 'contests',
    to: '/contests',
    label: 'Конкурси',
    icon: Trophy,
    group: 'primary',
    section: 'community',
  },
  {
    id: 'rewards',
    to: '/rewards',
    label: 'Нагороди',
    icon: Gift,
    group: 'primary',
    section: 'leisure',
  },
  {
    id: 'wheel',
    to: '/wheel',
    label: 'Колесо фортуни',
    icon: FerrisWheel,
    group: 'primary',
    section: 'leisure',
  },
  {
    id: 'letters',
    to: '/letters',
    label: 'Листи без адреси',
    icon: Mail,
    group: 'primary',
    section: 'leisure',
  },
  {
    id: 'shop',
    to: '/shop',
    label: 'Магазин',
    icon: Store,
    group: 'primary',
    section: 'leisure',
  },
  {
    id: 'auction',
    to: '/auction',
    label: 'Аукціон',
    icon: Gavel,
    group: 'primary',
    section: 'leisure',
  },
  {
    id: 'premium',
    to: '/premium',
    label: 'Преміум',
    icon: Crown,
    group: 'primary',
    section: 'leisure',
  },
  {
    id: 'administration',
    to: '/admin',
    label: 'Адміністрування',
    icon: Shield,
    group: 'workspace',
    anyOf: ADMIN_PERMISSIONS,
  },
  {
    id: 'economy',
    to: '/economy',
    label: 'Економіка',
    icon: Store,
    group: 'workspace',
    permission: 'economy.manage',
  },
  {
    id: 'honours-admin',
    to: '/honours-admin',
    label: 'Відзнаки',
    icon: Medal,
    group: 'workspace',
    permission: 'honours.manage',
  },
  {
    id: 'rules',
    to: '/rules',
    label: 'Правила',
    icon: ScrollText,
    group: 'help',
  },
  {
    id: 'socials',
    to: '/find-us',
    label: 'Де нас шукати',
    icon: AtSign,
    group: 'help',
  },
  {
    id: 'support',
    to: '/support',
    label: 'Підтримати',
    icon: HeartHandshake,
    group: 'help',
  },
  {
    id: 'suggest',
    to: '/suggest',
    label: 'Запропонувати',
    icon: Lightbulb,
    group: 'help',
  },
  {
    id: 'complaint',
    to: '/complaint',
    label: 'Поскаржитись',
    icon: Flag,
    group: 'help',
  },
  {
    id: 'profile',
    to: '/account',
    toFor: (me) => `/authors/${me.slug}`,
    label: 'Профіль',
    icon: UserRound,
    group: 'personal',
  },
  {
    id: 'achievements',
    to: '/achievements',
    label: 'Досягнення',
    icon: Award,
    group: 'personal',
  },
  {
    id: 'wallet',
    to: '/wallet',
    label: 'Гаманець',
    icon: Wallet,
    group: 'personal',
  },
  {
    id: 'appearance',
    to: '/appearance',
    label: 'Оформлення',
    icon: Shirt,
    group: 'personal',
  },
  {
    id: 'account',
    to: '/account',
    label: 'Налаштування',
    icon: Settings,
    group: 'personal',
  },
];

/** A path belongs to a prefix only on a segment boundary: "/author" is not active on "/authors/x". */
function under(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/** The single rule for "you are here", used by every menu. */
export function isActive(item: NavItem, pathname: string, me?: Me | null): boolean {
  if (item.to.includes('?')) return false;
  const to = me && item.toFor ? item.toFor(me) : item.to;
  if (item.exact) return pathname === to;
  if (item.toFor) return under(pathname, to);
  // One's own page is "Профіль" alone, though other authors belong to "Читати".
  if (me && under(pathname, `/authors/${me.slug}`)) return false;
  return [to, ...(item.also ?? [])].some((prefix) => under(pathname, prefix));
}

export function allowedFor(me: Me | null | undefined) {
  return (item: NavItem) => {
    const needed = item.anyOf ?? (item.permission ? [item.permission] : []);
    return !needed.length || needed.some((permission) => me?.permissions.includes(permission));
  };
}

/** Everything a person may open, split the way the menus need it. */
export function navigationFor(me: Me | null | undefined) {
  const items = NAVIGATION.filter(allowedFor(me));
  const byTab = (a: NavItem, b: NavItem) => (a.tab ?? 0) - (b.tab ?? 0);
  // Five fit a phone beside the "Меню" button the shell adds at the right, under the thumb.
  const tabs = items.filter((item) => item.tab !== undefined).sort(byTab);
  return {
    items,
    primary: items.filter((item) => item.group === 'primary'),
    workspaces: items.filter((item) => item.group === 'workspace'),
    help: items.filter((item) => item.group === 'help'),
    personal: items.filter((item) => item.group === 'personal'),
    /** The phone tab bar; the shell adds the "Меню" button after these. */
    tabs,
    /** What did not fit in the tab bar: shown in the "Ще" sheet. */
    more: items.filter((item) => !tabs.includes(item)),
    guest: NAVIGATION.filter((item) => item.public),
  };
}

/** Splits everyday sections into those always in sight and the titled parts; empty parts are left out. */
export function inSections(items: NavItem[]) {
  return {
    top: items.filter((item) => !item.section),
    sections: SECTIONS.map((section) => ({
      ...section,
      items: items.filter((item) => item.section === section.id),
    })).filter((section) => section.items.length),
  };
}

/** Focused flows (signing in, one-time links) that keep the plain frame without app navigation. */
const STANDALONE = [
  '/sign-in',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/verify-email',
];

export function isStandalone(pathname: string): boolean {
  return STANDALONE.some((prefix) => under(pathname, prefix));
}
