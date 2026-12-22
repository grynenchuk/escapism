import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api, unwrap } from '@/shared/api/client';
import { ApiError } from '@/shared/api/errors';
import type { components } from '@/shared/api/schema';

export type Simulator = components['schemas']['SimulatorOut'];
export type Dossier = components['schemas']['SimDossierIn'];
export type NewCharacter = components['schemas']['SimCharacterIn'];
export type Character = components['schemas']['SimCharacterOut'];
export type Sheet = components['schemas']['Sheet'];
export type SimAction = components['schemas']['SimActionOut'];

/** What the player wants to do. The server decides what comes of it. */
export type Intent =
  | { type: 'action'; action: SimAction['id']; title?: string; body?: string; sheet?: Sheet }
  | { type: 'event'; choice: number }
  | { type: 'end_week' };

const STATE = ['simulator'];
export const WORKS = ['simulator', 'works'];
export const WORKS_PER_PAGE = 5;

/** The game, or null when the player has no character yet. */
export function useSimulator() {
  return useQuery({
    queryKey: STATE,
    queryFn: async () => {
      try {
        return await unwrap(api.GET('/api/v1/me/simulator'));
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return null;
        throw error;
      }
    },
  });
}

export function useSimWorks(page: number) {
  return useQuery({
    queryKey: [...WORKS, page],
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/me/simulator/works', {
          params: { query: { limit: WORKS_PER_PAGE, offset: page * WORKS_PER_PAGE } },
        }),
      ),
  });
}

export function useCreateCharacter() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: NewCharacter) => unwrap(api.POST('/api/v1/manage/simulator', { body })),
    onSuccess: (state) => {
      client.setQueryData(STATE, state);
    },
  });
}

export function useSaveDossier() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: Dossier) => unwrap(api.PUT('/api/v1/manage/simulator/dossier', { body })),
    onSuccess: (state) => {
      client.setQueryData(STATE, state);
    },
  });
}

export function useRestart() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => unwrap(api.DELETE('/api/v1/manage/simulator')),
    onSuccess: () => {
      client.setQueryData(STATE, null);
    },
  });
}

export function useMove() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ intent, version }: { intent: Intent; version: number }) => {
      // A new id for each press: if the request is repeated on the way, it is still one move.
      const marks = { request_id: crypto.randomUUID(), version };
      const body =
        intent.type === 'action'
          ? { title: '', body: '', sheet: '' as const, ...intent, ...marks }
          : { ...intent, ...marks };
      return unwrap(api.POST('/api/v1/manage/simulator/moves', { body }));
    },
    onSuccess: (state, { intent }) => {
      client.setQueryData(STATE, state);
      if (intent.type === 'action' && intent.action === 'write')
        void client.invalidateQueries({ queryKey: WORKS });
    },
    // Another tab moved first, or the answer was lost: show what the server has now.
    onError: () => client.invalidateQueries({ queryKey: STATE }),
  });
}
