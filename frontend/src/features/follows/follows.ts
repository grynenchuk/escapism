import { useMutation, useQueryClient } from '@tanstack/react-query';

import { api, unwrap } from '@/shared/api/client';

/** Following is one-way: a reader follows an author, and nothing needs confirming. */

/** Follow or unfollow an author. Every list and author page that shows the state is refreshed afterwards. */
export function useSetFollow() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ slug, follow }: { slug: string; follow: boolean }) =>
      follow
        ? unwrap(api.PUT('/api/v1/follows/{slug}', { params: { path: { slug } } }))
        : unwrap(api.DELETE('/api/v1/follows/{slug}', { params: { path: { slug } } })),
    onSettled: async (_data, _error, { slug }) => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ['author', slug] }),
        client.invalidateQueries({ queryKey: ['contest'] }),
        client.invalidateQueries({ queryKey: ['people'] }),
        client.invalidateQueries({ queryKey: ['following'] }),
        client.invalidateQueries({ queryKey: ['followers'] }),
      ]);
    },
  });
}
