import type { InfiniteData, UseInfiniteQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';

import { useMe } from '@/features/auth/session';

import { MoreOnScroll } from '@/shared/components/MoreOnScroll';
import { ErrorState } from '@/shared/components/ErrorState';
import { Skeleton } from '@/shared/components/Loader';

import { ThreadItem } from './WorkDiscussion';
import type { FeedPage } from './social';

/** A paged list of comments or discussions, with loading, error and empty states. */
export function FeedList({
  query,
  empty,
  inSpace = false,
  readOnly = false,
}: {
  query: UseInfiniteQueryResult<InfiniteData<FeedPage>>;
  empty: ReactNode;
  /** The list is on the page of its community or event. */
  inSpace?: boolean;
  readOnly?: boolean;
}) {
  const posts = query.data?.pages.flatMap((page) => page.items) ?? [];
  const guest = !useMe().data;
  const navigate = useNavigate();
  if (query.isPending)
    return <Skeleton variant="post" count={4} label="Завантажуємо обговорення…" />;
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
      {posts.map((post) => (
        <ThreadItem
          key={post.id}
          post={post}
          showSubject={!inSpace}
          inSpace={inSpace}
          readOnly={readOnly}
          guest={guest}
          gate={() => void navigate('/sign-in')}
        />
      ))}
      {query.hasNextPage && !query.isPlaceholderData ? (
        <MoreOnScroll
          busy={query.isFetchingNextPage}
          failed={query.isFetchNextPageError}
          onMore={query.fetchNextPage}
        />
      ) : null}
    </>
  );
}
