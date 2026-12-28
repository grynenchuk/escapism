import { useQuery } from '@tanstack/react-query';

import { api, unwrap } from '@/shared/api/client';

import { BOUGHT_REACTIONS } from './kinds';

export const REACTION_SHELF = ['reactions'];
const SOLD = new Set<string>(BOUGHT_REACTIONS.map((one) => one.kind));

export function useReactionShelf(enabled = true) {
  return useQuery({
    queryKey: REACTION_SHELF,
    queryFn: () => unwrap(api.GET('/api/v1/reactions')),
    enabled,
  });
}

/** Whether a picker offers this kind: everything free, and of the sold ones what was bought. */
export function useCanPick(enabled: boolean): (kind: string) => boolean {
  const shelf = useReactionShelf(enabled);
  const owned = new Set(
    (Array.isArray(shelf.data) ? shelf.data : []).filter((one) => one.owned).map((one) => one.kind),
  );
  return (kind) => !SOLD.has(kind) || owned.has(kind);
}
