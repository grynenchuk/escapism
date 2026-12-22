import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api, unwrap } from '@/shared/api/client';

import type { EventImage, EventInput, EventType, Phase } from './types';

export interface EventFilters {
  q?: string;
  type?: EventType;
  category?: string;
  phase?: Phase;
  community?: string;
  mine?: boolean | 'favourite';
}

export const PAGE_SIZE = 12;

export function imageUrl(slug: string, id: string): string {
  return `/api/v1/events/${encodeURIComponent(slug)}/images/${encodeURIComponent(id)}`;
}

export function useEvents(filters: EventFilters = {}, limit = PAGE_SIZE) {
  return useInfiniteQuery({
    queryKey: ['events', filters, limit],
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET('/api/v1/events', {
          params: { query: { ...filters, limit, offset: pageParam } },
        }),
      ),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const seen = pages.reduce((sum, page) => sum + page.items.length, 0);
      return last.items.length && seen < last.total ? seen : undefined;
    },
  });
}

export function useEvent(slug: string) {
  return useQuery({
    queryKey: ['event', slug],
    queryFn: () => unwrap(api.GET('/api/v1/events/{slug}', { params: { path: { slug } } })),
  });
}

export function useParticipants(slug: string, enabled: boolean) {
  return useQuery({
    queryKey: ['participants', slug],
    enabled,
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/events/{slug}/participants', {
          params: { path: { slug }, query: { limit: 100 } },
        }),
      ),
  });
}

function useRefresh(slug?: string) {
  const client = useQueryClient();
  return () =>
    Promise.all(
      [['events'], ['event', slug], ['participants', slug]].map((queryKey) =>
        client.invalidateQueries({ queryKey }),
      ),
    );
}

/** Creates a draft, or changes the event at `slug`. */
export function useSaveEvent(slug?: string) {
  const refresh = useRefresh(slug);
  return useMutation({
    mutationFn: (body: EventInput) =>
      slug
        ? unwrap(api.PATCH('/api/v1/events/{slug}', { params: { path: { slug } }, body }))
        : unwrap(api.POST('/api/v1/events', { body })),
    onSuccess: refresh,
  });
}

export function useEventAction(slug: string) {
  const refresh = useRefresh(slug);
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (action: 'publish' | 'cancel' | 'archive' | 'delete') => {
      const params = { params: { path: { slug } } };
      if (action === 'publish') await unwrap(api.POST('/api/v1/events/{slug}/publish', params));
      else if (action === 'cancel') await unwrap(api.POST('/api/v1/events/{slug}/cancel', params));
      else if (action === 'archive')
        await unwrap(api.POST('/api/v1/events/{slug}/archive', params));
      else await unwrap(api.DELETE('/api/v1/events/{slug}', params));
    },
    // The deleted event is not asked for again: only the lists are.
    onSuccess: (_data, action) =>
      action === 'delete' ? client.invalidateQueries({ queryKey: ['events'] }) : refresh(),
  });
}

export function useParticipation(slug: string) {
  const refresh = useRefresh(slug);
  return useMutation({
    mutationFn: (join: boolean) => {
      const params = { params: { path: { slug } } };
      return join
        ? unwrap(api.PUT('/api/v1/events/{slug}/participation', params))
        : unwrap(api.DELETE('/api/v1/events/{slug}/participation', params));
    },
    onSettled: refresh,
  });
}

export function useUploadImage(slug: string) {
  const refresh = useRefresh(slug);
  return useMutation({
    mutationFn: ({ file, kind }: { file: File; kind: EventImage['kind'] }) =>
      unwrap(
        api.POST('/api/v1/events/{slug}/images', {
          params: { path: { slug }, query: { kind } },
          // The body is the file itself, not JSON.
          body: file as unknown as string,
          bodySerializer: (body) => body,
          headers: { 'Content-Type': file.type },
        }),
      ),
    onSettled: refresh,
  });
}

export function useDeleteImage(slug: string) {
  const refresh = useRefresh(slug);
  return useMutation({
    mutationFn: (image_id: string) =>
      unwrap(
        api.DELETE('/api/v1/events/{slug}/images/{image_id}', {
          params: { path: { slug, image_id } },
        }),
      ),
    onSettled: refresh,
  });
}

export function useFavourite(slug: string) {
  const refresh = useRefresh(slug);
  return useMutation({
    mutationFn: (favourite: boolean) => {
      const params = { params: { path: { slug } } };
      return favourite
        ? unwrap(api.PUT('/api/v1/events/{slug}/favourite', params))
        : unwrap(api.DELETE('/api/v1/events/{slug}/favourite', params));
    },
    onSettled: refresh,
  });
}

export type ParticipantChange =
  | { user: string; approve: true }
  | { user: string; remove: true; reason?: string }
  | { user: string; invite: true };

export function useChangeParticipant(slug: string) {
  const refresh = useRefresh(slug);
  return useMutation({
    mutationFn: async (change: ParticipantChange) => {
      const path = { slug, user_slug: change.user };
      if ('invite' in change)
        await unwrap(
          api.POST('/api/v1/events/{slug}/invitations', {
            params: { path: { slug } },
            body: { user_slug: change.user },
          }),
        );
      else if ('approve' in change)
        await unwrap(
          api.PATCH('/api/v1/events/{slug}/participants/{user_slug}', {
            params: { path },
            body: { status: 'going' },
          }),
        );
      else
        await unwrap(
          api.DELETE('/api/v1/events/{slug}/participants/{user_slug}', {
            params: { path },
            body: { reason: change.reason ?? '' },
          }),
        );
    },
    onSettled: refresh,
  });
}
