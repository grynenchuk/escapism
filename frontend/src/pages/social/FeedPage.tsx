import '@/features/social/social.css';

import { useQuery } from '@tanstack/react-query';
import { Feather } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import { Composer } from '@/features/social/Composer';
import { PostItem } from '@/features/social/PostItem';
import { type FeedScope, useFeed } from '@/features/social/social';
import { api, unwrap } from '@/shared/api/client';
import { ErrorState } from '@/shared/components/ErrorState';
import { Skeleton } from '@/shared/components/Loader';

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

export function FeedList({
  query,
  empty,
}: {
  query: ReturnType<typeof useFeed>;
  empty: React.ReactNode;
}) {
  const posts = query.data?.pages.flatMap((page) => page.items) ?? [];
  const more = useAutoMore(Boolean(query.hasNextPage) && !query.isFetchingNextPage, () => {
    void query.fetchNextPage();
  });
  if (query.isPending) return <Skeleton count={4} label="Завантажуємо дописи…" />;
  if (query.isError)
    return (
      <ErrorState compact title="Дописи не завантажились" onRetry={() => void query.refetch()} />
    );
  if (!posts.length) return <>{empty}</>;
  return (
    <>
      {posts.map((post) => (
        <PostItem key={post.id} post={post} />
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

/** Home for signed-in people: write something, then read what others wrote. */
export function FeedPage() {
  const [params, setParams] = useSearchParams();
  const scope: FeedScope = params.get('scope') === 'following' ? 'following' : 'all';
  const share = params.get('share');
  const compose = params.get('compose') === '1';
  const feed = useFeed(scope);
  const [dismissedShare, setDismissedShare] = useState<string | null>(null);
  const shared = useQuery({
    queryKey: ['work', share],
    queryFn: () =>
      unwrap(api.GET('/api/v1/works/{slug}', { params: { path: { slug: share ?? '' } } })),
    enabled: Boolean(share) && dismissedShare !== share,
  });
  const work =
    shared.data && dismissedShare !== share
      ? { slug: shared.data.slug, title: shared.data.title }
      : null;

  const setScope = (next: FeedScope) => {
    const copy = new URLSearchParams(params);
    if (next === 'all') copy.delete('scope');
    else copy.set('scope', next);
    setParams(copy, { replace: true });
    window.scrollTo({ top: 0 });
  };

  return (
    <div className="sp-column">
      <title>Головна · Escapism</title>
      <h1 className="sr-only">Стрічка</h1>
      <div className="sp-tabs" role="tablist" aria-label="Чиї дописи показувати">
        <button
          type="button"
          role="tab"
          aria-selected={scope === 'all'}
          onClick={() => {
            setScope('all');
          }}
        >
          Для тебе
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={scope === 'following'}
          onClick={() => {
            setScope('following');
          }}
        >
          Стежу
        </button>
      </div>

      <Composer
        autoFocus={compose || Boolean(work)}
        work={work}
        placeholder={work ? 'Що скажеш про цей твір?' : undefined}
        onClearWork={() => {
          setDismissedShare(share);
        }}
        onDone={() => {
          if (share || compose) {
            const copy = new URLSearchParams(params);
            copy.delete('share');
            copy.delete('compose');
            setParams(copy, { replace: true });
          }
        }}
      />

      <FeedList
        query={feed}
        empty={
          <div className="sp-empty">
            <Feather aria-hidden="true" size={40} />
            <strong>
              {scope === 'following' ? 'Тут поки тихо' : 'Стрічка чекає на перший допис'}
            </strong>
            <p>
              {scope === 'following'
                ? 'Тут з’являться дописи людей, за якими ти стежиш.'
                : 'Напиши кілька рядків — про книжку, яку читаєш, або текст, який пишеш.'}
            </p>
            {scope === 'following' ? (
              <Link to="/people" className="sp-button is-quiet">
                Знайти людей
              </Link>
            ) : null}
          </div>
        }
      />
    </div>
  );
}
