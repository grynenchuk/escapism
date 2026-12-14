import type { InfiniteData, UseInfiniteQueryResult } from '@tanstack/react-query';
import { type ReactNode, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router';

import { useMe } from '@/features/auth/session';

import { ErrorState } from '@/shared/components/ErrorState';
import { Skeleton } from '@/shared/components/Loader';

import { ThreadItem } from './WorkDiscussion';
import type { FeedPage } from './social';

/** Loads the next page when the end of the list comes near, with a button as the fallback. */
function useAutoMore(enabled: boolean, more: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) more();
      },
      { rootMargin: '600px 0px' },
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
    };
  }, [enabled, more]);
  return ref;
}

/** A paged list of comments or discussions, with loading, error and empty states. */
export function FeedList({
  query,
  empty,
}: {
  query: UseInfiniteQueryResult<InfiniteData<FeedPage>>;
  empty: ReactNode;
}) {
  const posts = query.data?.pages.flatMap((page) => page.items) ?? [];
  const guest = !useMe().data;
  const navigate = useNavigate();
  const more = useAutoMore(query.hasNextPage && !query.isFetchingNextPage, () => {
    void query.fetchNextPage();
  });
  if (query.isPending) return <Skeleton count={4} label="Завантажуємо обговорення…" />;
  if (query.isError)
    return (
      <ErrorState
        compact
        title="Обговорення не завантажились"
        onRetry={() => void query.refetch()}
      />
    );
  if (!posts.length) return <>{empty}</>;
  return (
    <>
      {posts.map((post) => (
        <ThreadItem
          key={post.id}
          post={post}
          showSubject
          guest={guest}
          gate={() => void navigate('/sign-in')}
        />
      ))}
      {query.hasNextPage ? (
        <div className="sp-more" ref={more}>
          <button
            type="button"
            className="sp-button is-quiet"
            disabled={query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}
          >
            {query.isFetchingNextPage ? 'Завантажуємо…' : 'Показати ще'}
          </button>
        </div>
      ) : null}
    </>
  );
}
