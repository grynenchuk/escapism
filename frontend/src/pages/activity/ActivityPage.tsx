import './activity.css';

import { useInfiniteQuery } from '@tanstack/react-query';
import { Bookmark, Heart, MessageCircle, Repeat2, SmilePlus, UserPlus } from 'lucide-react';
import { Link } from 'react-router';

import { since } from '@/features/social/social';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { ErrorState } from '@/shared/components/ErrorState';
import { Loader } from '@/shared/components/Loader';
import { plain } from '@/shared/lib/rich';

type Kind = components['schemas']['ActivityOut']['kind'];

const PAGE = 30;

const KINDS = {
  like: { icon: Heart, said: 'Тобі сподобався твір' },
  save: { icon: Bookmark, said: 'Твір на твоїй полиці' },
  repost: { icon: Repeat2, said: 'Твоє поширення' },
  reaction: { icon: SmilePlus, said: 'Твоя реакція на допис' },
  comment: { icon: MessageCircle, said: 'Твій коментар' },
  follow: { icon: UserPlus, said: 'Ти стежиш за автором' },
} satisfies Record<Kind, unknown>;

/** The reader's own history: what they liked, saved, shared, said and whom they began to follow. */
export function ActivityPage() {
  const history = useInfiniteQuery({
    queryKey: ['activity'],
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET('/api/v1/me/activity', {
          params: { query: { limit: PAGE, ...(pageParam ? { before: pageParam } : {}) } },
        }),
      ),
    initialPageParam: '',
    getNextPageParam: (last) => (last.length === PAGE ? last.at(-1)?.created_at : undefined),
    // Something may have been done since the last visit.
    staleTime: 0,
  });
  const items = history.data?.pages.flat() ?? [];

  return (
    <div className="activity">
      <title>Моя активність — Escapism</title>
      <header>
        <h1>Моя активність</h1>
        <p>Що ти вподобав, зберіг, поширив і написав. Цю сторінку бачиш лише ти.</p>
      </header>
      {history.isPending ? <Loader label="Гортаємо твою історію…" /> : null}
      {history.isError ? (
        <ErrorState title="Історія не завантажилась" onRetry={() => void history.refetch()} />
      ) : null}
      {history.isSuccess && !items.length ? (
        <p className="activity-empty">Тут поки порожньо.</p>
      ) : null}
      <ul>
        {items.map((item) => {
          const { icon: Icon, said } = KINDS[item.kind];
          return (
            <li key={`${item.kind}:${item.link}:${item.created_at}`}>
              <Link to={item.link}>
                <Icon aria-hidden="true" size={18} />
                <span>
                  <small>{said}</small>
                  {item.title ? <strong>{plain(item.title)}</strong> : null}
                  {item.text ? <span>«{plain(item.text)}»</span> : null}
                </span>
                <time dateTime={item.created_at}>{since(item.created_at)}</time>
              </Link>
            </li>
          );
        })}
      </ul>
      {history.hasNextPage ? (
        <button
          type="button"
          className="activity-more"
          disabled={history.isFetchingNextPage}
          onClick={() => void history.fetchNextPage()}
        >
          Показати давніше
        </button>
      ) : null}
    </div>
  );
}
