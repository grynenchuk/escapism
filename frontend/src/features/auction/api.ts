import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useRefresh } from '@/features/economy/api';
import { api, unwrap } from '@/shared/api/client';

/* The weekly author auction. Who may bid, how much and who won are decided by the server. */

const AUCTION = ['auction'] as const;

export function useAuction() {
  return useQuery({
    queryKey: [...AUCTION, 'mine'],
    queryFn: () => unwrap(api.GET('/api/v1/me/auction')),
    // Others bid while the page sits open.
    refetchInterval: 30_000,
  });
}

/** Who won this week at the auction. */
export function useWeekAuthor() {
  return useQuery({
    queryKey: [...AUCTION, 'winner'],
    queryFn: () => unwrap(api.GET('/api/v1/auction/winner')),
    staleTime: 5 * 60_000,
  });
}

export function useBid() {
  const client = useQueryClient();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ amount, requestId }: { amount: number; requestId: string }) =>
      unwrap(api.POST('/api/v1/me/auction/bids', { body: { amount, request_id: requestId } })),
    // Also after a refusal: someone may have bid higher meanwhile.
    onSettled: () => Promise.all([refresh(), client.invalidateQueries({ queryKey: AUCTION })]),
  });
}
