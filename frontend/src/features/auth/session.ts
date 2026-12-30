import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api, unwrap } from '@/shared/api/client';
import { ApiError } from '@/shared/api/errors';
import type { components } from '@/shared/api/schema';
import { safePath } from '@/shared/lib/safePath';

export type Me = components['schemas']['Me'];
export type Role = components['schemas']['Role'];
export type DeviceSession = components['schemas']['SessionOut'];

export const ME = ['me'] as const;
export const SESSIONS = ['me', 'sessions'] as const;

/** The signed-in person, or null for a visitor. Other failures are real errors. */
export async function fetchMe(): Promise<Me | null> {
  try {
    return await unwrap(api.GET('/api/v1/me'));
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

export function useMe() {
  return useQuery({ queryKey: ME, queryFn: fetchMe, staleTime: 5 * 60_000 });
}

/** Everything known about the previous person is dropped when someone signs in or out. */
export function useSessionChange() {
  const client = useQueryClient();
  return (me: Me | null) => {
    client.removeQueries({ predicate: (query) => query.queryKey[0] !== ME[0] });
    // Nor do the words the previous person could not send wait for the next one.
    const mutations = client.getMutationCache();
    for (const unsent of mutations.findAll({ status: 'error' })) mutations.remove(unsent);
    client.setQueryData(ME, me);
    void client.invalidateQueries({ queryKey: SESSIONS });
  };
}

export function useSignIn() {
  const signedIn = useSessionChange();
  return useMutation({
    mutationFn: (body: { email: string; password: string }) =>
      unwrap(api.POST('/api/v1/auth/login', { body })),
    onSuccess: signedIn,
  });
}

export function useRegister() {
  const signedIn = useSessionChange();
  return useMutation({
    mutationFn: (body: {
      email: string;
      password: string;
      alias: string;
      accept_terms: true;
      is_public: boolean;
      invite?: string;
    }) => unwrap(api.POST('/api/v1/auth/register', { body })),
    onSuccess: signedIn,
  });
}

export function useSignOut() {
  const signedIn = useSessionChange();
  return useMutation({
    mutationFn: () => unwrap(api.POST('/api/v1/auth/logout')),
    onSettled: () => {
      signedIn(null);
    },
  });
}

/** Where Google sends the person back to after signing in. Only paths on this site. */
export function googleSignInUrl(next: string, invite?: string | null): string {
  const query = new URLSearchParams({ next: safePath(next, '/'), ...(invite ? { invite } : {}) });
  return `/api/v1/auth/google?${query.toString()}`;
}

/** Messages for `?error=` after Google sends the person back. */
export const GOOGLE_ERRORS: Record<string, string> = {
  google: 'Вхід через Google перервано. Спробуй ще раз.',
  google_failed: 'Google не відповів. Спробуй ще раз трохи згодом.',
  google_unverified:
    'Google не підтвердив твою адресу. Увійди паролем або підтвердь адресу в Google.',
  google_mismatch: 'Ця адреса вже пов’язана з іншим обліковим записом Google.',
  google_unavailable: 'Вхід через Google зараз недоступний. Увійди паролем.',
  suspended: 'Обліковий запис призупинено. Напиши нам, якщо вважаєш це помилкою.',
};
