import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';

import { ME } from '@/features/auth/session';
import { WALLET } from '@/features/economy/api';
import { ApiError } from '@/shared/api/errors';

/** Only failures that may pass on their own are repeated. A refusal would be refused again. */
export function shouldRetry(failures: number, error: Error): boolean {
  const temporary = error instanceof ApiError && (error.code === 'network' || error.status >= 500);
  return temporary && failures < 2;
}

export function createQueryClient(): QueryClient {
  // The session can end while a page is open: signed out elsewhere, suspended, or expired. Whichever request
  // finds out, the person is treated as a visitor, and private pages send them to sign in.
  const onError = (error: Error) => {
    if (error instanceof ApiError && error.code === 'not_authenticated') {
      client.setQueryData(ME, null);
    }
  };
  const client: QueryClient = new QueryClient({
    queryCache: new QueryCache({ onError }),
    mutationCache: new MutationCache({
      onError,
      // Many actions pay Sparks (writing, publishing, following), so the balance is looked at again.
      // Those marked `free` never do: a like or a glance must not cost one more request.
      onSuccess: (_data, _variables, _context, mutation) => {
        if (!mutation.meta?.['free']) void client.invalidateQueries({ queryKey: WALLET });
      },
    }),
    defaultOptions: { queries: { staleTime: 60_000, retry: shouldRetry } },
  });
  return client;
}
