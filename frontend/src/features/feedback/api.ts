import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';

type Schemas = components['schemas'];

export function useSupport() {
  return useQuery({ queryKey: ['support'], queryFn: () => unwrap(api.GET('/api/v1/support')) });
}

export function useSocials() {
  return useQuery({ queryKey: ['socials'], queryFn: () => unwrap(api.GET('/api/v1/socials')) });
}

export function useSendComplaint() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: Schemas['ComplaintIn']) => unwrap(api.POST('/api/v1/complaints', { body })),
    onSuccess: () => client.invalidateQueries({ queryKey: ['my-complaints'] }),
  });
}

export function useSendSuggestion() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: Schemas['SuggestionIn']) =>
      unwrap(api.POST('/api/v1/suggestions', { body })),
    onSuccess: () => client.invalidateQueries({ queryKey: ['my-suggestions'] }),
  });
}

export function useMyComplaints(limit: number) {
  return useQuery({
    queryKey: ['my-complaints', limit],
    queryFn: () => unwrap(api.GET('/api/v1/me/complaints', { params: { query: { limit } } })),
    placeholderData: (before) => before,
  });
}

export function useMySuggestions(limit: number) {
  return useQuery({
    queryKey: ['my-suggestions', limit],
    queryFn: () => unwrap(api.GET('/api/v1/me/suggestions', { params: { query: { limit } } })),
    placeholderData: (before) => before,
  });
}
