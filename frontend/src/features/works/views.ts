import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useSyncExternalStore } from 'react';

import type { components } from '@/shared/api/schema';

type Marks = components['schemas']['WorkMarks'];

/**
 * The views to show beside the likes of a work. A like just given also counts a view on the server, but the
 * number on the page is older: it never falls behind the likes.
 */
export function useShownViews(work: {
  slug: string;
  view_count: number;
  like_count?: number;
  liked?: boolean;
}) {
  const client = useQueryClient();
  // What the like button keeps. Only looked at: a query of its own would ask the server for every card.
  const now = useSyncExternalStore(
    useCallback((changed: () => void) => client.getQueryCache().subscribe(changed), [client]),
    () => client.getQueryData<Marks>(['work-marks', work.slug])?.liked,
  );
  const before = Number(work.liked ?? false);
  const likes = (work.like_count ?? 0) - before + Number(now ?? before);
  return Math.max(work.view_count, likes);
}
