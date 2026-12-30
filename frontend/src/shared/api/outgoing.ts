import { type MutationKey, useMutationState, useQueryClient } from '@tanstack/react-query';

/** How long words that did not go through wait to be sent again. */
export const KEEP_UNSENT = 30 * 60_000;

/** Something already shown to its writer while the server has not answered yet. */
export interface Outgoing<V> {
  id: string;
  variables: V;
  /** When it was sent, by this device's clock. */
  at: string;
  failed: boolean;
  error: Error | null;
  retry: () => void;
  discard: () => void;
}

/**
 * What is on its way under this key, oldest first, and what did not get there. Shown among the things
 * the server has already accepted, so that nobody waits for the network to see their own words. The
 * mutation needs this `mutationKey`, `gcTime: KEEP_UNSENT`, and an `onSuccess` that puts the answer
 * into the cache before it returns: then one takes the place of the other without a gap.
 */
export function useOutgoing<V>(mutationKey: MutationKey): Outgoing<V>[] {
  const client = useQueryClient();
  const states = useMutationState({
    filters: {
      mutationKey,
      predicate: ({ state }) => state.status === 'pending' || state.status === 'error',
    },
    select: ({ mutationId, state }) => ({ mutationId, state }),
  });
  return states.map(({ mutationId, state }) => {
    const cache = client.getMutationCache();
    const find = () => cache.getAll().find((mutation) => mutation.mutationId === mutationId);
    return {
      id: `pending-${String(mutationId)}`,
      variables: state.variables as V,
      at: new Date(state.submittedAt).toISOString(),
      failed: state.status === 'error',
      error: state.error,
      retry: () => {
        const failed = find();
        if (failed?.state.status !== 'error') return;
        cache.remove(failed);
        cache
          .build(client, failed.options)
          .execute(failed.state.variables)
          // A second failure shows up in the list, as the first one did.
          .catch(() => undefined);
      },
      discard: () => {
        const failed = find();
        if (failed) cache.remove(failed);
      },
    };
  });
}

export const isOutgoing = (id: string) => id.startsWith('pending-');
