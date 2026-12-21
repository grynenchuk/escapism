import type { InfiniteData, UseInfiniteQueryResult } from '@tanstack/react-query';
import { type ReactNode, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router';

import { useMe } from '@/features/auth/session';

import { ErrorState } from '@/shared/components/ErrorState';
import { Skeleton } from '@/shared/components/Loader';

import { PostItem } from './PostItem';
import { ThreadItem } from './WorkDiscussion';
import type { FeedPage, Post } from './social';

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
  filter,
  threads = false,
  inSpace = false,
  readOnly = false,
}: {
  query: UseInfiniteQueryResult<InfiniteData<FeedPage>>;
  empty: ReactNode;
  /** Shows only some of the loaded posts; further pages keep loading until some match. */
  filter?: ((post: Post) => boolean) | undefined;
  /** As in Threads: replies are not unfolded in the list, each post opens on its own page. */
  threads?: boolean;
  /** The list is on the page of its community or event. */
  inSpace?: boolean;
  readOnly?: boolean;
}) {
  const loaded = query.data?.pages.flatMap((page) => page.items) ?? [];
  const posts = filter ? loaded.filter(filter) : loaded;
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
  if (!posts.length && !query.hasNextPage) return <>{empty}</>;
  return (
    <>
      {posts.map((post) =>
        threads ? (
          <PostItem key={post.id} post={post} showSubject openOnTap />
        ) : (
          <ThreadItem
            key={post.id}
            post={post}
            showSubject={!inSpace}
            inSpace={inSpace}
            readOnly={readOnly}
            guest={guest}
            gate={() => void navigate('/sign-in')}
          />
        ),
      )}
      {query.hasNextPage ? (
        <div className="sp-more" ref={more}>
          <button
            type="button"
            className="sp-button is-quiet"
            disabled={query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}
          >
            {query.isFetchingNextPage
              ? 'Завантажуємо…'
              : posts.length
                ? 'Показати ще'
                : 'Шукати далі'}
          </button>
        </div>
      ) : null}
    </>
  );
}
