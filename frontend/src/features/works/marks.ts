import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useMe } from '@/features/auth/session';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';

type Marks = components['schemas']['WorkMarks'];
type Mark = 'like' | 'save';

const FIELD = { like: 'liked', save: 'saved' } as const;
const NONE: Marks = { liked: false, saved: false };

/** One mark of one work: shown at once and put back if the server refuses. */
function useSetMark(slug: string, mark: Mark) {
  const client = useQueryClient();
  const queryKey = ['work-marks', slug];
  const mutationKey = ['work-mark', slug, mark];
  const path = { params: { path: { slug } } };
  const show = (on: boolean) => {
    client.setQueryData<Marks>(queryKey, (marks) => ({ ...(marks ?? NONE), [FIELD[mark]]: on }));
  };
  return useMutation({
    mutationKey,
    // Quick clicks reach the server in the order they were made.
    scope: { id: mutationKey.join(':') },
    mutationFn: (on: boolean) => {
      if (mark === 'like')
        return unwrap(
          on
            ? api.PUT('/api/v1/works/{slug}/like', path)
            : api.DELETE('/api/v1/works/{slug}/like', path),
        );
      return unwrap(
        on
          ? api.PUT('/api/v1/works/{slug}/save', path)
          : api.DELETE('/api/v1/works/{slug}/save', path),
      );
    },
    onMutate: async (on) => {
      await client.cancelQueries({ queryKey });
      show(on);
    },
    onError: (_error, on) => {
      show(!on);
    },
    onSettled: () => client.invalidateQueries({ queryKey }),
  });
}

/** The signed-in reader's like and save of a work. A guest has none and asks the server nothing. */
export function useWorkMarks(slug: string) {
  const signedIn = Boolean(useMe().data);
  const query = useQuery({
    queryKey: ['work-marks', slug],
    queryFn: () => unwrap(api.GET('/api/v1/works/{slug}/marks', { params: { path: { slug } } })),
    enabled: signedIn,
  });
  const like = useSetMark(slug, 'like');
  const save = useSetMark(slug, 'save');
  const { liked, saved } = query.data ?? NONE;
  return {
    liked,
    saved,
    toggleLike: () => {
      like.mutate(!liked);
    },
    toggleSave: () => {
      save.mutate(!saved);
    },
  };
}
