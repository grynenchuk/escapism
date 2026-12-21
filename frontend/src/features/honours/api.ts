import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';

export function useHonours(slug: string) {
  return useQuery({
    queryKey: ['honours', slug],
    queryFn: () =>
      unwrap(api.GET('/api/v1/authors/{slug}/honours', { params: { path: { slug } } })),
  });
}

export function useMyHonours() {
  return useQuery({
    queryKey: ['honours', 'me'],
    queryFn: () => unwrap(api.GET('/api/v1/me/honours')),
  });
}

export function useHonoursSettings(slug: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: components['schemas']['HonoursSettings']) =>
      unwrap(api.PATCH('/api/v1/me/honours', { body })),
    onSuccess: () => client.invalidateQueries({ queryKey: ['honours', slug] }),
  });
}

export function useCertificate(number: string) {
  return useQuery({
    queryKey: ['certificate', number],
    queryFn: () =>
      unwrap(api.GET('/api/v1/certificates/{number}', { params: { path: { number } } })),
    retry: false,
  });
}

export const certificatePdf = (number: string) =>
  `/api/v1/certificates/${encodeURIComponent(number)}/pdf`;

export function useContestAwards(slug: string) {
  return useQuery({
    queryKey: ['contest-awards', slug],
    queryFn: () =>
      unwrap(api.GET('/api/v1/contests/{slug}/awards', { params: { path: { slug } } })),
  });
}

export function useDecisions(slug: string) {
  return useQuery({
    queryKey: ['decisions', slug],
    queryFn: () =>
      unwrap(api.GET('/api/v1/contests/{slug}/decisions', { params: { path: { slug } } })),
    // The form is filled from this once; a background refetch must not undo what is being edited.
    staleTime: Infinity,
    gcTime: 0,
  });
}

export function useConfirmResults(slug: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: components['schemas']['ConfirmResults']) =>
      unwrap(api.POST('/api/v1/contests/{slug}/confirm', { params: { path: { slug } }, body })),
    onSuccess: () =>
      Promise.all(
        [
          ['contest', slug],
          ['decisions', slug],
          ['contest-awards', slug],
          ['awards'],
          ['honours'],
        ].map((queryKey) => client.invalidateQueries({ queryKey })),
      ),
  });
}
