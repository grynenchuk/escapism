import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { type Me, ME, useMe } from '@/features/auth/session';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';

/*
 * Everything about Sparks, the shop and what people wear. Pages use these hooks; nothing else calls
 * these endpoints. Balances and prices always come from the server.
 */

export type Category = components['schemas']['Category'];
export type Design = components['schemas']['DesignOut'];
export type Item = components['schemas']['ItemOut'];
export type Rewards = components['schemas']['RewardsOut'];
export type Transaction = components['schemas']['TransactionOut'];
export type Win = components['schemas']['WinOut'];
export type Spin = components['schemas']['SpinOut'];
export type LetterWin = components['schemas']['LetterOut'];
export type LetterDraw = components['schemas']['LettersOut'];
export type Wheel = components['schemas']['WheelOut'];
/** Category to item slug. */
export type Appearance = Record<string, string>;

export const WALLET = ['wallet'] as const;
export const SHOP = ['shop'] as const;
export const REWARDS = ['rewards'] as const;
export const MONTH = ['month'] as const;
export const INVITATIONS = ['invitations'] as const;
export const DESIGNS = ['designs'] as const;

export function useWallet() {
  const signedIn = Boolean(useMe().data);
  return useQuery({
    queryKey: WALLET,
    queryFn: () => unwrap(api.GET('/api/v1/me/wallet')),
    enabled: signedIn,
    // Likes and new followers pay while the page just sits open.
    refetchInterval: 60_000,
  });
}

export function useHistory(direction: 'in' | 'out' | null, page: number, size: number) {
  return useQuery({
    queryKey: [...WALLET, 'history', direction, page],
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/me/wallet/transactions', {
          params: {
            query: { limit: size, offset: page * size, ...(direction ? { direction } : {}) },
          },
        }),
      ),
    placeholderData: (previous) => previous,
  });
}

/** How every item looks, so that anyone's badge and frame can be drawn. */
export function useDesigns() {
  const query = useQuery({
    queryKey: DESIGNS,
    queryFn: () => unwrap(api.GET('/api/v1/shop/designs')),
    staleTime: 5 * 60_000,
    select: toMap,
  });
  return query.data;
}

function toMap(designs: Design[]): Map<string, Design> {
  return new Map(designs.map((design) => [design.slug, design]));
}

export function useShop() {
  return useQuery({ queryKey: SHOP, queryFn: () => unwrap(api.GET('/api/v1/shop')) });
}

export function useRewards() {
  return useQuery({ queryKey: REWARDS, queryFn: () => unwrap(api.GET('/api/v1/me/rewards')) });
}

/** After anything that may have moved Sparks or items. */
export function useRefresh() {
  const client = useQueryClient();
  return () =>
    Promise.all([WALLET, SHOP, REWARDS].map((queryKey) => client.invalidateQueries({ queryKey })));
}

export function usePurchase() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (item: Item) =>
      unwrap(
        api.POST('/api/v1/shop/items/{item_id}/purchase', {
          params: { path: { item_id: item.id } },
          body: { expected_price: item.price },
        }),
      ),
    // Also after a refusal: the price or the balance on screen may be out of date.
    onSettled: refresh,
  });
}

/** Keeps the new look in the cached account, so it shows at once, without reloading. */
function useShow() {
  const client = useQueryClient();
  return (appearance: Appearance) => {
    client.setQueryData<Me | null>(ME, (me) => (me ? { ...me, appearance } : me));
    void client.invalidateQueries({ queryKey: SHOP });
  };
}

/** Puts items on (a slug) or takes them off (null). */
export function useWear() {
  const show = useShow();
  return useMutation({
    mutationFn: (slots: Partial<Record<Category, string | null>>) =>
      unwrap(
        api.PUT('/api/v1/me/appearance', {
          body: { slots: slots as Record<Category, string | null> },
        }),
      ),
    onSuccess: (result) => {
      show(result.appearance);
    },
  });
}

export function useResetAppearance() {
  const show = useShow();
  return useMutation({
    mutationFn: () => unwrap(api.DELETE('/api/v1/me/appearance')),
    onSuccess: (result) => {
      show(result.appearance);
    },
  });
}

export function useClaimDaily() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: () => unwrap(api.POST('/api/v1/me/rewards/daily')),
    onSettled: refresh,
  });
}

export function useClaimAchievement() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (code: string) =>
      unwrap(api.POST('/api/v1/me/rewards/achievements/{code}', { params: { path: { code } } })),
    onSettled: refresh,
  });
}

/** The result is shown by the page before balances are refreshed, so the draw is not given away. */
export function useLottery() {
  return useMutation({ mutationFn: () => unwrap(api.POST('/api/v1/me/rewards/lottery')) });
}

/**
 * One spin of the wheel of fortune. Like the lottery, the result is shown by the page before balances
 * are refreshed, so the wheel is not given away while it turns.
 */
export function useSpin() {
  return useMutation({
    mutationFn: (requestId: string) =>
      unwrap(api.POST('/api/v1/me/rewards/wheel', { body: { request_id: requestId } })),
  });
}

/** Today's free letter. The page refreshes balances once the letter has been read. */
export function useOpenLetter() {
  return useMutation({
    mutationFn: (envelope: number) =>
      unwrap(api.POST('/api/v1/me/rewards/letter', { body: { envelope } })),
  });
}

export function plural(n: number, one: string, few: string, many: string): string {
  const mod10 = Math.abs(n) % 10;
  const mod100 = Math.abs(n) % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

export const sparks = (n: number) =>
  `${n.toLocaleString('uk-UA')} ${plural(n, 'Іскорка', 'Іскорки', 'Іскорок')}`;
