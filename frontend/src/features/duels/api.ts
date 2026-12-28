import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';

export type Duel = components['schemas']['DuelOut'];
export type Call = components['schemas']['CallOut'];
export type Member = Duel['members'][number];
export type Theme = components['schemas']['ThemeOut'];
export type ThemeDetail = components['schemas']['ThemeDetail'];
export type Period = 'month' | 'year' | 'all';

export function useDuels(mine: boolean) {
  return useQuery({
    queryKey: ['duels', mine],
    queryFn: () => unwrap(api.GET('/api/v1/duels', { params: { query: { mine, limit: 50 } } })),
  });
}

export function useDuel(id: string) {
  return useQuery({
    queryKey: ['duel', id],
    queryFn: () =>
      unwrap(api.GET('/api/v1/duels/{duel_id}', { params: { path: { duel_id: id } } })),
  });
}

export function useChallenge() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: components['schemas']['ChallengeIn']) =>
      unwrap(api.POST('/api/v1/duels', { body })),
    onSuccess: () => client.invalidateQueries({ queryKey: ['duels'] }),
  });
}

/** Challenges to anyone that still wait for a rival. */
export function useCalls() {
  return useQuery({
    queryKey: ['duel-calls'],
    queryFn: () => unwrap(api.GET('/api/v1/duels/calls')),
  });
}

function useCallsChange() {
  const client = useQueryClient();
  return () =>
    Promise.all([
      client.invalidateQueries({ queryKey: ['duel-calls'] }),
      client.invalidateQueries({ queryKey: ['duels'] }),
    ]);
}

export function useOpenCall() {
  const onSuccess = useCallsChange();
  return useMutation({
    mutationFn: (body: components['schemas']['CallIn']) =>
      unwrap(api.POST('/api/v1/duels/calls', { body })),
    onSuccess,
  });
}

/** Refreshed after a failure too: somebody else may have been faster. */
export function useAnswerCall() {
  const onSettled = useCallsChange();
  return useMutation({
    mutationFn: ({ id, title, body }: { id: string; title: string; body: string }) =>
      unwrap(
        api.POST('/api/v1/duels/calls/{call_id}/accept', {
          params: { path: { call_id: id } },
          body: { title, body },
        }),
      ),
    onSettled,
  });
}

export function useTakeCallBack() {
  const onSettled = useCallsChange();
  return useMutation({
    mutationFn: (call_id: string) =>
      unwrap(api.DELETE('/api/v1/duels/calls/{call_id}', { params: { path: { call_id } } })),
    onSettled,
  });
}

type Move =
  | { do: 'accept'; teammates: string[]; title?: string; body?: string }
  | { do: 'decline' | 'cancel' }
  | { do: 'call' | 'release'; slug: string }
  | { do: 'text'; title: string; body: string }
  | { do: 'vote'; author_slug: string };

/** Everything done inside one duel answers with the duel as it is now. */
export function useMove(id: string) {
  const client = useQueryClient();
  const params = { path: { duel_id: id } };
  return useMutation({
    mutationFn: (move: Move) => {
      if (move.do === 'text')
        return unwrap(
          api.PUT('/api/v1/duels/{duel_id}/text', {
            params,
            body: { title: move.title, body: move.body },
          }),
        );
      if (move.do === 'vote')
        return unwrap(
          api.POST('/api/v1/duels/{duel_id}/vote', {
            params,
            body: { author_slug: move.author_slug },
          }),
        );
      if (move.do === 'accept')
        return unwrap(
          api.POST('/api/v1/duels/{duel_id}/accept', {
            params,
            body: {
              teammates: move.teammates,
              title: move.title ?? '',
              body: move.body ?? '',
            },
          }),
        );
      if (move.do === 'call')
        return unwrap(
          api.POST('/api/v1/duels/{duel_id}/members', { params, body: { slug: move.slug } }),
        );
      if (move.do === 'release')
        return unwrap(
          api.DELETE('/api/v1/duels/{duel_id}/members/{slug}', {
            params: { path: { duel_id: id, slug: move.slug } },
          }),
        );
      return unwrap(api.POST(`/api/v1/duels/{duel_id}/${move.do}`, { params }));
    },
    onSuccess: (duel) => {
      client.setQueryData(['duel', id], duel);
      return client.invalidateQueries({ queryKey: ['duels'] });
    },
  });
}

export function useRanking(period: Period) {
  return useQuery({
    queryKey: ['duel-ranking', period],
    queryFn: () => unwrap(api.GET('/api/v1/duels/ranking', { params: { query: { period } } })),
  });
}

/** Who voted for one's side: asked only for a member of the duel. */
export function useVoters(id: string, enabled: boolean) {
  return useQuery({
    queryKey: ['duel-voters', id],
    queryFn: () =>
      unwrap(api.GET('/api/v1/duels/{duel_id}/voters', { params: { path: { duel_id: id } } })),
    enabled,
  });
}

export function useBuyVoters(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () =>
      unwrap(api.POST('/api/v1/duels/{duel_id}/voters', { params: { path: { duel_id: id } } })),
    onSuccess: (voters) => {
      client.setQueryData(['duel-voters', id], voters);
      return client.invalidateQueries({ queryKey: ['wallet'] });
    },
  });
}

const THEMES = ['duel-themes'];

export function useThemes() {
  return useQuery({
    queryKey: THEMES,
    queryFn: () => unwrap(api.GET('/api/v1/duels/themes')),
  });
}

export function useTheme(id: string) {
  return useQuery({
    queryKey: ['duel-theme', id],
    queryFn: () =>
      unwrap(api.GET('/api/v1/duels/themes/{theme_id}', { params: { path: { theme_id: id } } })),
  });
}

type ThemeMove =
  { do: 'text'; title: string; body: string } | { do: 'withdraw' | 'vote'; slug: string };

/** Everything done with a theme answers with the theme as it is now. */
export function useThemeMove(id: string) {
  const client = useQueryClient();
  const path = { theme_id: id };
  return useMutation({
    mutationFn: (move: ThemeMove) => {
      if (move.do === 'text')
        return unwrap(
          api.PUT('/api/v1/duels/themes/{theme_id}/entry', {
            params: { path },
            body: { title: move.title, body: move.body },
          }),
        );
      if (move.do === 'vote')
        return unwrap(
          api.POST('/api/v1/duels/themes/{theme_id}/vote', {
            params: { path },
            body: { author_slug: move.slug },
          }),
        );
      return unwrap(
        api.DELETE('/api/v1/duels/themes/{theme_id}/entries/{slug}', {
          params: { path: { ...path, slug: move.slug } },
        }),
      );
    },
    onSuccess: (theme) => {
      client.setQueryData(['duel-theme', id], theme);
      return client.invalidateQueries({ queryKey: THEMES });
    },
  });
}

export function useAddTheme() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: components['schemas']['ThemeIn']) =>
      unwrap(api.POST('/api/v1/duels/themes', { body })),
    onSuccess: () => client.invalidateQueries({ queryKey: THEMES }),
  });
}

export function useRemoveTheme() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (theme_id: string) =>
      unwrap(api.DELETE('/api/v1/duels/themes/{theme_id}', { params: { path: { theme_id } } })),
    onSuccess: () => client.invalidateQueries({ queryKey: THEMES }),
  });
}
