import type { components } from '@/shared/api/schema';

export type Permission = components['schemas']['Permission'];

export interface AdminSection {
  /** The address under /admin; empty is the overview itself. */
  path: string;
  label: string;
  permission: Permission;
}

/** The sections of the administration, in menu order. The API checks the same permissions. */
export const ADMIN_SECTIONS: AdminSection[] = [
  { path: '', label: 'Огляд', permission: 'analytics.view' },
  { path: 'analytics', label: 'Аналітика', permission: 'analytics.view' },
  { path: 'users', label: 'Користувачі', permission: 'user.view' },
  { path: 'works', label: 'Твори', permission: 'work.edit_any' },
  { path: 'comments', label: 'Коментарі', permission: 'comment.moderate' },
  { path: 'complaints', label: 'Скарги', permission: 'complaint.review' },
  { path: 'suggestions', label: 'Пропозиції', permission: 'suggestion.review' },
  { path: 'support', label: 'Підтримати', permission: 'support.manage' },
  { path: 'organizers', label: 'Організатори та судді', permission: 'organizers.manage' },
  { path: 'categories', label: 'Категорії', permission: 'taxonomy.manage' },
  { path: 'audit', label: 'Журнал дій', permission: 'audit.view' },
  { path: 'system', label: 'Система', permission: 'jobs.manage' },
];

/** Older admin pages with addresses of their own, linked from the same menu. */
export const ADMIN_LINKS: { to: string; label: string; permission: Permission }[] = [
  { to: '/honours-admin', label: 'Відзнаки', permission: 'honours.manage' },
  { to: '/economy', label: 'Економіка', permission: 'economy.manage' },
];

/** Any of these opens the administration. */
export const ADMIN_PERMISSIONS: Permission[] = [
  ...new Set(ADMIN_SECTIONS.map((section) => section.permission)),
];
