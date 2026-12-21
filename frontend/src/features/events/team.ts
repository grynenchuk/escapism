import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';

import type { EventItem } from './types';

export type TeamMember = components['schemas']['TeamMemberOut'];
export type TeamRole = components['schemas']['TeamRole'];
export type EventPermission = components['schemas']['EventPermission'];
export type TeamScope = NonNullable<components['schemas']['TeamInvitation']['scopes']>[number];
export type Invitation = components['schemas']['TeamInvitation'];

export const ROLE_LABELS: Record<TeamRole, string> = {
  organizer: 'Організатор',
  co_organizer: 'Співорганізатор',
  coordinator: 'Координатор',
  moderator: 'Модератор',
  jury_chair: 'Голова журі',
  jury: 'Журі',
};

export const SCOPE_LABELS: Record<TeamScope, string> = {
  participants: 'Учасники',
  competitions: 'Змагання',
};

export const PERMISSION_LABELS: Record<EventPermission, string> = {
  'event.settings': 'Налаштування доступу',
  'event.delete': 'Видалення події',
  'event.transfer': 'Передача власності',
  'event.edit': 'Редагування події',
  'event.publish': 'Публікація події',
  'event.cancel': 'Скасування події',
  'team.manage': 'Керування командою',
  'participants.manage': 'Керування учасниками',
  announce: 'Оголошення',
  'discussion.moderate': 'Модерація обговорення',
  'competition.manage': 'Керування змаганнями',
  'submission.screen': 'Перевірка робіт',
  'submission.disqualify': 'Дискваліфікація робіт',
  'jury.manage': 'Керування журі',
  'review.write': 'Оцінювання',
  'review.read_all': 'Усі оцінки',
  'results.confirm': 'Підтвердження результатів',
  'results.publish': 'Публікація результатів',
};

/** What can be handed to someone on top of their role (the server's list). */
const DELEGATABLE: EventPermission[] = [
  'event.edit',
  'event.publish',
  'event.cancel',
  'participants.manage',
  'announce',
  'discussion.moderate',
  'competition.manage',
  'submission.screen',
  'submission.disqualify',
  'jury.manage',
  'review.read_all',
  'results.publish',
];

const RANK: Record<TeamRole, number> = {
  organizer: 4,
  co_organizer: 3,
  coordinator: 2,
  moderator: 2,
  jury_chair: 2,
  jury: 1,
};

export const SCOPED: TeamRole[] = ['co_organizer', 'coordinator'];

export function may(event: EventItem, permission: EventPermission): boolean {
  return event.my_permissions.includes(permission);
}

/**
 * Whether the viewer stands above a role: the same rule the server applies, used only to offer
 * controls. The server decides.
 */
export function standsOver(event: EventItem, role: TeamRole): boolean {
  const rank = may(event, 'event.transfer')
    ? 5
    : Math.max(
        0,
        ...event.my_roles.filter((r) => r.status === 'accepted').map((r) => RANK[r.role]),
      );
  return (
    (may(event, 'team.manage') && RANK[role] < rank) ||
    (role === 'jury' && may(event, 'jury.manage'))
  );
}

export function delegatable(event: EventItem): EventPermission[] {
  return DELEGATABLE.filter((permission) => may(event, permission));
}

export function useTeam(slug: string) {
  return useQuery({
    queryKey: ['team', slug],
    queryFn: () => unwrap(api.GET('/api/v1/events/{slug}/team', { params: { path: { slug } } })),
  });
}

export function useTeamLog(slug: string, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: ['team', slug, 'log'],
    enabled,
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET('/api/v1/events/{slug}/team/log', {
          params: { path: { slug }, query: { limit: 30, offset: pageParam } },
        }),
      ),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const seen = pages.reduce((sum, page) => sum + page.items.length, 0);
      return last.items.length && seen < last.total ? seen : undefined;
    },
  });
}

export type TeamAction =
  | { type: 'invite'; invitation: Invitation }
  | { type: 'answer'; role: TeamRole; accept: boolean }
  | { type: 'change'; user: string; role: TeamRole; scopes: TeamScope[]; extra: EventPermission[] }
  | { type: 'remove'; user: string; role: TeamRole }
  | { type: 'transfer'; user: string }
  | { type: 'community'; community: string; add: boolean };

/** Every change to who runs an event, and to the communities that run it together. */
export function useTeamAction(slug: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (action: TeamAction) => {
      const params = { params: { path: { slug } } };
      switch (action.type) {
        case 'invite':
          await unwrap(
            api.POST('/api/v1/events/{slug}/team', { ...params, body: action.invitation }),
          );
          break;
        case 'answer':
          await unwrap(
            api.PUT('/api/v1/events/{slug}/team/me', {
              ...params,
              body: { role: action.role, accept: action.accept },
            }),
          );
          break;
        case 'change':
          await unwrap(
            api.PATCH('/api/v1/events/{slug}/team/{user_slug}/{role}', {
              params: { path: { slug, user_slug: action.user, role: action.role } },
              body: { scopes: action.scopes, extra_permissions: action.extra },
            }),
          );
          break;
        case 'remove':
          await unwrap(
            api.DELETE('/api/v1/events/{slug}/team/{user_slug}/{role}', {
              params: { path: { slug, user_slug: action.user, role: action.role } },
            }),
          );
          break;
        case 'transfer':
          await unwrap(
            api.POST('/api/v1/events/{slug}/transfer', {
              ...params,
              body: { user_slug: action.user },
            }),
          );
          break;
        case 'community': {
          const target = { params: { path: { slug, community: action.community } } };
          await unwrap(
            action.add
              ? api.POST('/api/v1/events/{slug}/communities/{community}', target)
              : api.DELETE('/api/v1/events/{slug}/communities/{community}', target),
          );
          break;
        }
      }
    },
    // Roles change what the event page offers, so the event is asked for again too.
    onSettled: () =>
      Promise.all(
        [['team', slug], ['event', slug], ['events'], ['event-invitations']].map((queryKey) =>
          client.invalidateQueries({ queryKey }),
        ),
      ),
  });
}

/** Events that ask a community to run them together. For its owner and administrators. */
export function useEventInvitations(community: string) {
  return useQuery({
    queryKey: ['event-invitations', community],
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/communities/{slug}/event-invitations', {
          params: { path: { slug: community } },
        }),
      ),
  });
}
