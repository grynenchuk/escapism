import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';

import { api, unwrap } from '@/shared/api/client';

import type {
  Ballot,
  ContestChange,
  ContestInput,
  ContestPhase,
  ContestScope,
  Entry,
  EntryInput,
  ScoreInput,
} from './types';

export const PAGE_SIZE = 12;
// The most entries the API gives at once.
const ENTRY_PAGE = 200;

export function useContests(
  filters: {
    phase?: ContestPhase;
    mine?: boolean;
    judging?: boolean;
    q?: string;
    scope?: ContestScope;
    category?: string;
    community?: string;
  } = {},
  limit = PAGE_SIZE,
) {
  return useInfiniteQuery({
    queryKey: ['contests', filters, limit],
    // The old list stays on screen until the new one has come.
    placeholderData: keepPreviousData,
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET('/api/v1/contests', {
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

export function useContest(slug: string) {
  return useQuery({
    queryKey: ['contest', slug],
    queryFn: () => unwrap(api.GET('/api/v1/contests/{slug}', { params: { path: { slug } } })),
    refetchOnMount: 'always',
  });
}

/** Every entry at once: a ballot is chosen from all of them. */
export function useEntries(slug: string) {
  return useQuery({
    queryKey: ['entries', slug],
    queryFn: async () => {
      const all: Entry[] = [];
      for (;;) {
        const page = await unwrap(
          api.GET('/api/v1/contests/{slug}/entries', {
            params: { path: { slug }, query: { limit: ENTRY_PAGE, offset: all.length } },
          }),
        );
        all.push(...page.items);
        if (!page.items.length || all.length >= page.total) return all;
      }
    },
  });
}

export function useResults(slug: string) {
  return useQuery({
    queryKey: ['results', slug],
    queryFn: () =>
      unwrap(api.GET('/api/v1/contests/{slug}/results', { params: { path: { slug } } })),
  });
}

export function useAwards(slug: string) {
  return useQuery({
    queryKey: ['awards', slug],
    queryFn: () => unwrap(api.GET('/api/v1/authors/{slug}/awards', { params: { path: { slug } } })),
  });
}

function useRefresh(slug?: string) {
  const client = useQueryClient();
  return () =>
    Promise.all(
      [['contests'], ['contest', slug], ['entries', slug]].map((queryKey) =>
        client.invalidateQueries({ queryKey }),
      ),
    );
}

export function useCreateContest() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (body: ContestInput) => unwrap(api.POST('/api/v1/contests', { body })),
    onSuccess: refresh,
  });
}

export function useUpdateContest(slug: string) {
  const refresh = useRefresh(slug);
  return useMutation({
    mutationFn: (body: ContestChange) =>
      unwrap(api.PATCH('/api/v1/contests/{slug}', { params: { path: { slug } }, body })),
    onSuccess: refresh,
  });
}

export function useContestAction(slug: string) {
  const refresh = useRefresh(slug);
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (action: 'publish' | 'cancel' | 'delete') => {
      const params = { params: { path: { slug } } };
      if (action === 'publish') await unwrap(api.POST('/api/v1/contests/{slug}/publish', params));
      else if (action === 'cancel')
        await unwrap(api.POST('/api/v1/contests/{slug}/cancel', params));
      else await unwrap(api.DELETE('/api/v1/contests/{slug}', params));
    },
    // The deleted contest is not asked for again: only the lists are.
    onSuccess: (_data, action) =>
      action === 'delete' ? client.invalidateQueries({ queryKey: ['contests'] }) : refresh(),
  });
}

export function useSaveEntry(slug: string, id?: string) {
  const refresh = useRefresh(slug);
  return useMutation({
    mutationFn: (body: EntryInput) =>
      id
        ? unwrap(
            api.PATCH('/api/v1/contests/{slug}/entries/{entry_id}', {
              params: { path: { slug, entry_id: id } },
              body,
            }),
          )
        : unwrap(api.POST('/api/v1/contests/{slug}/entries', { params: { path: { slug } }, body })),
    onSuccess: refresh,
  });
}

export function useRemoveEntry(slug: string) {
  const refresh = useRefresh(slug);
  return useMutation({
    /** No reason when an author takes their own entry back. */
    mutationFn: ({ id, reason }: { id: string; reason?: string }) =>
      unwrap(
        api.DELETE('/api/v1/contests/{slug}/entries/{entry_id}', {
          params: { path: { slug, entry_id: id } },
          ...(reason ? { body: { reason } } : {}),
        }),
      ),
    onSettled: refresh,
  });
}

export function useVote(slug: string) {
  const refresh = useRefresh(slug);
  return useMutation({
    mutationFn: (body: Ballot) =>
      unwrap(api.PUT('/api/v1/contests/{slug}/ballot', { params: { path: { slug } }, body })),
    onSettled: refresh,
  });
}

export function useCategories() {
  return useQuery({
    queryKey: ['categories'],
    queryFn: () => unwrap(api.GET('/api/v1/categories')),
  });
}

export function useContestAccess(enabled = true) {
  return useQuery({
    queryKey: ['contest-access'],
    queryFn: () => unwrap(api.GET('/api/v1/me/contest-access')),
    enabled,
  });
}

export function useRequestQualification() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      kind: 'organizer' | 'judge';
      category_id: string | null;
      message: string;
    }) => unwrap(api.POST('/api/v1/me/contest-qualifications', { body })),
    onSuccess: () => client.invalidateQueries({ queryKey: ['contest-access'] }),
  });
}

export function useJudges(slug: string) {
  return useQuery({
    queryKey: ['judges', slug],
    queryFn: () =>
      unwrap(api.GET('/api/v1/contests/{slug}/judges', { params: { path: { slug } } })),
  });
}

/** Invite, take away, answer an invitation, or offer oneself. */
export function useJuryChange(slug: string) {
  const refresh = useRefresh(slug);
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (
      change: { invite: string } | { remove: string } | { accept: boolean } | { offer: true },
    ) => {
      if ('invite' in change)
        await unwrap(
          api.POST('/api/v1/contests/{slug}/judges', {
            params: { path: { slug } },
            body: { user: change.invite },
          }),
        );
      else if ('remove' in change)
        await unwrap(
          api.DELETE('/api/v1/contests/{slug}/judges/{judge}', {
            params: { path: { slug, judge: change.remove } },
          }),
        );
      else if ('offer' in change)
        await unwrap(api.POST('/api/v1/contests/{slug}/judges/me', { params: { path: { slug } } }));
      else
        await unwrap(
          api.PUT('/api/v1/contests/{slug}/judges/me', {
            params: { path: { slug } },
            body: change,
          }),
        );
    },
    onSettled: () =>
      Promise.all([refresh(), client.invalidateQueries({ queryKey: ['judges', slug] })]),
  });
}

export function useJudgingQueue(slug: string) {
  return useQuery({
    queryKey: ['judging', slug],
    queryFn: () =>
      unwrap(api.GET('/api/v1/contests/{slug}/judging', { params: { path: { slug } } })),
  });
}

export function useScore(slug: string, entryId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: ScoreInput) =>
      unwrap(
        api.PUT('/api/v1/contests/{slug}/judging/{entry_id}', {
          params: { path: { slug, entry_id: entryId } },
          body,
        }),
      ),
    onSuccess: () => client.invalidateQueries({ queryKey: ['judging', slug] }),
  });
}

export function useScoreSheet(slug: string) {
  return useQuery({
    queryKey: ['scores', slug],
    queryFn: () =>
      unwrap(api.GET('/api/v1/contests/{slug}/scores', { params: { path: { slug } } })),
  });
}

export function useAnnouncement(slug: string) {
  return useQuery({
    queryKey: ['announcement', slug],
    queryFn: () =>
      unwrap(api.GET('/api/v1/contests/{slug}/announcement', { params: { path: { slug } } })),
    retry: false,
  });
}

export function usePublishOutcome(slug: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: { community: string; words: string }) =>
      unwrap(
        api.POST('/api/v1/contests/{slug}/announcement', { params: { path: { slug } }, body }),
      ),
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: ['announcement', slug] }),
        client.invalidateQueries({ queryKey: ['space-posts'] }),
      ]),
  });
}
