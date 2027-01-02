import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import { useMe } from '@/features/auth/session';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';

type Marks = components['schemas']['WorkMarks'];
type Mark = 'like' | 'save' | 'repost';

const FIELD = { like: 'liked', save: 'saved', repost: 'reposted' } as const;
const NONE: Marks = { liked: false, saved: false, reposted: false };

/** What the server is known to keep while quick clicks follow one another; one for the whole run. */
interface Run {
  kept: boolean;
}

/** One mark of one work: shown at once and put back if the server refuses. */
function useSetMark(slug: string, mark: Mark) {
  const client = useQueryClient();
  const me = useMe().data;
  const queryKey = ['work-marks', slug];
  const mutationKey = ['work-mark', slug, mark];
  const path = { params: { path: { slug } } };
  const shown = () => (client.getQueryData<Marks>(queryKey) ?? NONE)[FIELD[mark]];
  const show = (on: boolean) => {
    client.setQueryData<Marks>(queryKey, (marks) => ({ ...(marks ?? NONE), [FIELD[mark]]: on }));
  };
  const change = useMutation<unknown, Error, boolean, Run>({
    mutationKey,
    // Quick clicks reach the server in the order they were made.
    scope: { id: mutationKey.join(':') },
    meta: { free: true },
    mutationFn: (on: boolean) => {
      if (mark === 'like')
        return unwrap(
          on
            ? api.PUT('/api/v1/works/{slug}/like', path)
            : api.DELETE('/api/v1/works/{slug}/like', path),
        );
      if (mark === 'save')
        return unwrap(
          on
            ? api.PUT('/api/v1/works/{slug}/save', path)
            : api.DELETE('/api/v1/works/{slug}/save', path),
        );
      return unwrap(
        on
          ? api.PUT('/api/v1/works/{slug}/repost', path)
          : api.DELETE('/api/v1/works/{slug}/repost', path),
      );
    },
    // Nothing is waited for here: the heart must change in the frame of the tap.
    onMutate: (on) => {
      void client.cancelQueries({ queryKey });
      const [before] = client
        .getMutationCache()
        .findAll({ mutationKey, status: 'pending' })
        .flatMap(({ state }) => (state.context ? [state.context as Run] : []));
      const run = before ?? { kept: shown() };
      show(on);
      return run;
    },
    onError: (_error, _on, run) => {
      // A later click of the run is still on its way: what it shows stays, and it will answer for it.
      if (run && client.isMutating({ mutationKey }) === 1) show(run.kept);
    },
    onSuccess: (_data, on, run) => {
      run.kept = on;
      // The bookcase takes this in when it is next looked at, not under an open volume.
      if (mark === 'save')
        void client.invalidateQueries({ queryKey: ['shelf'], refetchType: 'none' });
      // A repost appears on the reader's own page and leaves it.
      if (mark === 'repost' && me)
        void Promise.all([
          client.invalidateQueries({ queryKey: ['author', me.slug] }),
          client.invalidateQueries({ queryKey: ['author-reposts', me.slug] }),
        ]);
    },
    onSettled: () => {
      // While another mark of this work is on its way, the server's answer would undo it on screen.
      if (client.isMutating({ mutationKey: ['work-mark', slug] }) > 1) return;
      // Not returned: the next click would wait for the answer.
      void client.invalidateQueries({ queryKey });
    },
  });
  // What is kept, not what was drawn last: a second tap may come before the first is on screen.
  return () => {
    change.mutate(!shown());
  };
}

/**
 * The signed-in reader's marks on a work. A guest has none and asks the server nothing; a list that
 * already brought the marks passes them as `known`, so its cards never ask one by one, not even on coming
 * back to the page: what is new reaches them with the list.
 */
export function useWorkMarks(slug: string, known?: Marks) {
  const signedIn = Boolean(useMe().data);
  const query = useQuery({
    queryKey: ['work-marks', slug],
    queryFn: () => unwrap(api.GET('/api/v1/works/{slug}/marks', { params: { path: { slug } } })),
    enabled: signedIn,
    initialData: known,
    // The list is fetched again as a whole; a card asking for itself would repeat it, one request a card.
    ...(known ? { staleTime: Infinity } : {}),
  });
  // What the list says anew replaces what was kept. Only a change does: an old list, shown again, must not
  // undo a mark made since.
  const client = useQueryClient();
  const listed = known && `${String(known.liked)} ${String(known.saved)} ${String(known.reposted)}`;
  const before = useRef(listed);
  useEffect(() => {
    if (before.current === listed) return;
    before.current = listed;
    if (known) client.setQueryData<Marks>(['work-marks', slug], known);
  });
  const toggleLike = useSetMark(slug, 'like');
  const toggleSave = useSetMark(slug, 'save');
  const toggleRepost = useSetMark(slug, 'repost');
  const { liked, saved, reposted } = query.data ?? NONE;
  return {
    liked,
    saved,
    reposted,
    /** False until the server has said what the reader marked. */
    loaded: query.data !== undefined,
    toggleLike,
    toggleSave,
    toggleRepost,
  };
}
