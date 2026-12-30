import { type InfiniteData, useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useCallback } from 'react';
import { Link, useLocation } from 'react-router';

import { handedOf } from '@/features/discovery/deck';
import { LiteraryTinder } from '@/features/discovery/LiteraryTinder';
import { ErrorState } from '@/shared/components/ErrorState';
import { Skeleton } from '@/shared/components/Loader';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { useBack } from '@/shared/lib/useBack';

/*
 * The literary Tinder gets its own page: on the home page it sat at the very bottom and was easy to
 * miss. It is opened from the menu ("Відкриття") and from the card on the home page.
 */

type Deck = components['schemas']['Page_AuthorWorkCard_'];

const DECK = ['tinder-deck'];
const AT_ONCE = 50;

export function DiscoverPage() {
  const back = useBack('/reader');
  const client = useQueryClient();
  const handed = handedOf(useLocation().state);
  const catalogue = useInfiniteQuery({
    queryKey: DECK,
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET('/api/v1/works', {
          params: { query: { unliked: true, limit: AT_ONCE, offset: pageParam } },
        }),
      ),
    initialPageParam: 0,
    // What was liked meanwhile has left the list on the server, so it does not count towards the offset.
    getNextPageParam: (last: Deck, pages: Deck[]) =>
      last.items.length < AT_ONCE
        ? undefined
        : pages.flatMap((page) => page.items).filter((work) => !work.liked).length,
    // Dealt anew on each visit, but not reshuffled under the reader's hand.
    gcTime: 0,
    staleTime: Infinity,
  });
  const works = [
    ...new Map(
      [...handed, ...(catalogue.data?.pages.flatMap((page) => page.items) ?? [])].map((work) => [
        work.id,
        work,
      ]),
    ).values(),
  ];

  const { fetchNextPage, hasNextPage, isFetching, isFetchNextPageError } = catalogue;
  const more = useCallback(() => {
    if (!isFetching) void fetchNextPage();
  }, [fetchNextPage, isFetching]);
  const markLiked = (slug: string) => {
    client.setQueryData<InfiniteData<Deck, number>>(
      DECK,
      (data) =>
        data && {
          ...data,
          pages: data.pages.map((page) => ({
            ...page,
            items: page.items.map((work) => (work.slug === slug ? { ...work, liked: true } : work)),
          })),
        },
    );
  };

  return (
    <div className="discover">
      <Link to="/reader" onClick={back} className="feed-more-link discover-back">
        <ArrowLeft aria-hidden="true" size={14} /> Назад
      </Link>
      {catalogue.isPending && !works.length ? <Skeleton count={1} label="Тасуємо колоду…" /> : null}
      {catalogue.isError && !catalogue.data ? (
        <ErrorState
          compact
          title="Колода не завантажилась"
          onRetry={() => void catalogue.refetch()}
        />
      ) : null}
      {catalogue.data || works.length ? (
        <LiteraryTinder
          works={works}
          onMore={catalogue.isPending || (hasNextPage && !isFetchNextPageError) ? more : undefined}
          onLiked={markLiked}
        />
      ) : null}
    </div>
  );
}
