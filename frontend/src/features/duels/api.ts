import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';

export type Duel = components['schemas']['DuelOut'];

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

type Move =
  | { do: 'accept' | 'decline' | 'cancel' }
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
      return unwrap(api.POST(`/api/v1/duels/{duel_id}/${move.do}`, { params }));
    },
    onSuccess: (duel) => {
      client.setQueryData(['duel', id], duel);
      return client.invalidateQueries({ queryKey: ['duels'] });
    },
  });
}
