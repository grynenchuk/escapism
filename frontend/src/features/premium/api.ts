import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { ME, type Me, useMe } from '@/features/auth/session';
import { useRefresh } from '@/features/economy/api';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';

/* Premium and promotion. Prices, terms and what Premium opens are decided by the server. */

export type Premium = components['schemas']['PremiumOut'];
export type Plan = components['schemas']['PlanOut'];
export type Promotions = components['schemas']['PromotionsOut'];
export type PromotionPlan = components['schemas']['PromotionPlanOut'];
export type Target = { post_id: string } | { work_id: string };

const PREMIUM = ['premium'] as const;
const PROMOTIONS = ['promotions', 'mine'] as const;
const PROMOTED = ['promotions', 'shown'] as const;

/** Only published works of an open profile can be shown to others; the server checks it again. */
export function canPromote(me: Me): boolean {
  return me.is_public && me.permissions.includes('work.create');
}

/** One's own page with the choice of what to promote already open. */
export function promotePath(slug: string): string {
  return `/authors/${slug}?promote=1`;
}

/** Whether the signed-in person has Premium now. */
export function useIsPremium(): boolean {
  const until = useMe().data?.premium_until;
  return Boolean(until);
}

export function usePremium() {
  return useQuery({ queryKey: PREMIUM, queryFn: () => unwrap(api.GET('/api/v1/me/premium')) });
}

export function useBuyPremium() {
  const client = useQueryClient();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ plan, requestId }: { plan: Plan; requestId: string }) =>
      unwrap(
        api.POST('/api/v1/me/premium', {
          body: { plan: plan.code, expected_price: plan.price, request_id: requestId },
        }),
      ),
    onSettled: () =>
      Promise.all([
        refresh(),
        ...[ME, PREMIUM, PROMOTIONS].map((queryKey) => client.invalidateQueries({ queryKey })),
      ]),
  });
}

export function usePromotions(enabled = true) {
  return useQuery({
    queryKey: PROMOTIONS,
    queryFn: () => unwrap(api.GET('/api/v1/me/promotions')),
    enabled,
  });
}

export function usePromote() {
  const client = useQueryClient();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (body: Target & { hours: number; price: number; requestId: string }) =>
      unwrap(
        api.POST('/api/v1/me/promotions', {
          body: {
            ...('post_id' in body ? { post_id: body.post_id } : { work_id: body.work_id }),
            hours: body.hours,
            expected_price: body.price,
            request_id: body.requestId,
          },
        }),
      ),
    onSettled: () =>
      Promise.all([
        refresh(),
        ...[PROMOTIONS, PROMOTED].map((queryKey) => client.invalidateQueries({ queryKey })),
      ]),
  });
}

/** What is being promoted now. Every fetch counts as a showing, so it is not fetched again at once. */
export function usePromoted() {
  return useQuery({
    queryKey: PROMOTED,
    queryFn: () => unwrap(api.GET('/api/v1/promotions')),
    staleTime: 5 * 60_000,
  });
}
