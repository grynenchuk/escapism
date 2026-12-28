import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';

import type { ImageSlotKind, MemberStatus, MemberUpdate } from './types';

export type CommunitySort = 'members' | 'newest' | 'joined' | 'name';

export interface CommunityFilters {
  q?: string;
  category?: string;
  mine?: boolean;
  sort?: CommunitySort;
}

export const PAGE_SIZE = 12;

export function useCommunities(filters: CommunityFilters = {}, limit = PAGE_SIZE) {
  return useInfiniteQuery({
    queryKey: ['communities', filters, limit],
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET('/api/v1/communities', {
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

/** The categories the catalogue can be narrowed to. */
export function useCommunityCategories() {
  return useQuery({
    queryKey: ['communities', 'categories'],
    queryFn: () => unwrap(api.GET('/api/v1/communities/categories')),
  });
}

export function useCommunity(slug: string) {
  return useQuery({
    queryKey: ['community', slug],
    queryFn: () => unwrap(api.GET('/api/v1/communities/{slug}', { params: { path: { slug } } })),
  });
}

export type CommunityInput = components['schemas']['CommunityCreate'] & { tags: string[] };

/** Lists, the community itself, its people and its events all show membership. */
function useRefresh(slug?: string) {
  const client = useQueryClient();
  return () =>
    Promise.all(
      [['communities'], ['community', slug], ['members', slug], ['events'], ['event']].map(
        (queryKey) => client.invalidateQueries({ queryKey }),
      ),
    );
}

export function useCreateCommunity() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (body: CommunityInput) => unwrap(api.POST('/api/v1/communities', { body })),
    onSuccess: refresh,
  });
}

export function useUpdateCommunity(slug: string) {
  const refresh = useRefresh(slug);
  return useMutation({
    mutationFn: (body: CommunityInput) =>
      unwrap(api.PATCH('/api/v1/communities/{slug}', { params: { path: { slug } }, body })),
    onSuccess: refresh,
  });
}

export function useDeleteCommunity(slug: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () =>
      unwrap(api.DELETE('/api/v1/communities/{slug}', { params: { path: { slug } } })),
    onSuccess: () => client.invalidateQueries({ queryKey: ['communities'] }),
  });
}

export function useMembership(slug: string) {
  const refresh = useRefresh(slug);
  return useMutation({
    mutationFn: (join: boolean) => {
      const params = { params: { path: { slug } } };
      return join
        ? unwrap(api.PUT('/api/v1/communities/{slug}/membership', params))
        : unwrap(api.DELETE('/api/v1/communities/{slug}/membership', params));
    },
    onSettled: refresh,
  });
}

export function useMembers(slug: string, status: MemberStatus, enabled = true) {
  return useQuery({
    queryKey: ['members', slug, status],
    enabled,
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/communities/{slug}/members', {
          params: { path: { slug }, query: { status, limit: 50 } },
        }),
      ),
  });
}

export type MemberChange =
  | { user: string; remove: true; reason?: string }
  | { user: string; status?: MemberUpdate['status']; role?: MemberUpdate['role'] };

export function useChangeMember(slug: string) {
  const refresh = useRefresh(slug);
  return useMutation({
    mutationFn: (change: MemberChange) => {
      const params = { path: { slug, user_slug: change.user } };
      if ('remove' in change)
        return unwrap(
          api.DELETE('/api/v1/communities/{slug}/members/{user_slug}', {
            params,
            body: { reason: change.reason ?? '' },
          }),
        );
      const { status, role } = change;
      return unwrap(
        api.PATCH('/api/v1/communities/{slug}/members/{user_slug}', {
          params,
          body: { ...(status ? { status } : {}), ...(role ? { role } : {}) },
        }),
      );
    },
    onSettled: refresh,
  });
}

export function useInvite(slug: string) {
  const refresh = useRefresh(slug);
  return useMutation({
    mutationFn: (user_slug: string) =>
      unwrap(
        api.POST('/api/v1/communities/{slug}/invitations', {
          params: { path: { slug } },
          body: { user_slug },
        }),
      ),
    onSettled: refresh,
  });
}

export function useCommunityImage(slug: string) {
  const refresh = useRefresh(slug);
  const upload = useMutation({
    mutationFn: ({ file, kind }: { file: File; kind: ImageSlotKind }) =>
      unwrap(
        api.POST('/api/v1/communities/{slug}/images/{kind}', {
          params: { path: { slug, kind } },
          // The body is the file itself, not JSON.
          body: file as unknown as string,
          bodySerializer: (body) => body,
          headers: { 'Content-Type': file.type },
        }),
      ),
    onSettled: refresh,
  });
  const remove = useMutation({
    mutationFn: (kind: ImageSlotKind) =>
      unwrap(
        api.DELETE('/api/v1/communities/{slug}/images/{kind}', {
          params: { path: { slug, kind } },
        }),
      ),
    onSettled: refresh,
  });
  return { upload, remove };
}
