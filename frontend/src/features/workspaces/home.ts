import type { Me } from '@/features/auth/session';

/** Put people in the workspace that can use the most specialized tools they have. */
export function homeFor(me: Me): string {
  const permissions = new Set(me.permissions);
  if (permissions.has('settings.manage')) return '/administration';
  if (permissions.has('work.review')) return '/editor';
  if (permissions.has('user.view')) return '/moderation';
  if (permissions.has('work.create')) return '/author';
  return '/reader';
}
