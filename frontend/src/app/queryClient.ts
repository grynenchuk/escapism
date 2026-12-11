import { QueryClient } from '@tanstack/react-query';

import { ApiError } from '@/shared/api/errors';

/** Only failures that may pass on their own are repeated. A refusal would be refused again. */
export function shouldRetry(failures: number, error: Error): boolean {
  const temporary = error instanceof ApiError && (error.code === 'network' || error.status >= 500);
  return temporary && failures < 2;
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: { queries: { staleTime: 60_000, retry: shouldRetry } },
  });
}
