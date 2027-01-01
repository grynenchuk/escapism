import './activity.css';

import { useInfiniteQuery } from '@tanstack/react-query';
import { Bookmark, Heart, MessageCircle, Repeat2, SmilePlus, UserPlus } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';

import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { ErrorState } from '@/shared/components/ErrorState';
import { Loader } from '@/shared/components/Loader';
import { Tabs } from '@/shared/components/Tabs';
import { plain } from '@/shared/lib/rich';

import { bounds, dayName, type Period, PERIODS } from './period';

type Item = components['schemas']['ActivityOut'];
type Kind = Item['kind'];

const PAGE = 30;

const KINDS = {
  like: { icon: Heart, tab: 'Лайки', said: 'Тобі сподобався твір' },
  comment: { icon: MessageCircle, tab: 'Коментарі', said: 'Твій коментар' },
  repost: { icon: Repeat2, tab: 'Поширення', said: 'Твоє поширення' },
  save: { icon: Bookmark, tab: 'Полиця', said: 'Твір на твоїй полиці' },
  reaction: { icon: SmilePlus, tab: 'Реакції', said: 'Твоя реакція на допис' },
  follow: { icon: UserPlus, tab: 'Підписки', said: 'Ти стежиш за автором' },
} satisfies Record<Kind, unknown>;

/** The reader's own history: what they liked, saved, shared, said and whom they began to follow. */
export function ActivityPage() {
  const [params, setParams] = useSearchParams();
  const period = PERIODS.find(([id]) => id === params.get('period'))?.[0] ?? 'all';
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';

  const change = (name: string, value: string) => {
    setParams(
      (before) => {
        const next = new URLSearchParams(before);
        if (value) next.set(name, value);
        else next.delete(name);
        return next;
      },
      { replace: true, preventScrollReset: true },
    );
  };

  const filters = (
    <div className="activity-period">
      <div role="group" aria-label="За який час">
        {PERIODS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={id === period}
            onClick={() => {
              change('period', id === 'all' ? '' : id);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {period === 'dates' ? (
        <div className="activity-dates">
          <label>
            Від
            <input
              type="date"
              value={from}
              max={to || undefined}
              onChange={(event) => {
                change('from', event.target.value);
              }}
            />
          </label>
          <label>
            До
            <input
              type="date"
              value={to}
              min={from || undefined}
              onChange={(event) => {
                change('to', event.target.value);
              }}
            />
          </label>
        </div>
      ) : null}
    </div>
  );

  const section = (kind: Kind | null) => (
    <>
      {filters}
      <History kind={kind} period={period} from={from} to={to} />
    </>
  );

  return (
    <div className="activity">
      <title>Моя активність — Escapism</title>
      <header>
        <h1>Моя активність</h1>
        <p>Що ти вподобав, зберіг, поширив і написав. Цю сторінку бачиш лише ти.</p>
      </header>
      <Tabs
        label="Вид активності"
        tabs={[
          { id: 'all', label: 'Усе', content: section(null) },
          ...(Object.keys(KINDS) as Kind[]).map((kind) => ({
            id: kind,
            label: KINDS[kind].tab,
            content: section(kind),
          })),
        ]}
      />
    </div>
  );
}

function History({
  kind,
  period,
  from,
  to,
}: {
  kind: Kind | null;
  period: Period;
  from: string;
  to: string;
}) {
  const history = useInfiniteQuery({
    queryKey: ['activity', kind, period, from, to],
    queryFn: ({ pageParam }) => {
      const edges = bounds(period, from, to);
      return unwrap(
        api.GET('/api/v1/me/activity', {
          params: {
            query: {
              limit: PAGE,
              ...edges,
              ...(kind ? { kind } : {}),
              ...(pageParam ? { before: pageParam } : {}),
            },
          },
        }),
      );
    },
    initialPageParam: '',
    getNextPageParam: (last) => (last.length === PAGE ? last.at(-1)?.created_at : undefined),
    // Something may have been done since the last visit.
    staleTime: 0,
  });
  const items = history.data?.pages.flat() ?? [];
  const days = new Map<string, Item[]>();
  for (const item of items) {
    const name = dayName(item.created_at);
    days.set(name, [...(days.get(name) ?? []), item]);
  }

  if (history.isPending) return <Loader label="Гортаємо твою історію…" />;
  if (history.isError && !items.length)
    return <ErrorState title="Історія не завантажилась" onRetry={() => void history.refetch()} />;
  if (!items.length)
    return (
      <p className="activity-empty">
        {kind || period !== 'all' ? 'За таким вибором нічого немає.' : 'Тут поки порожньо.'}
      </p>
    );

  return (
    <>
      {[...days].map(([name, events]) => (
        <section key={name} className="activity-day">
          <h2>{name}</h2>
          <ul>
            {events.map((item) => {
              const { icon: Icon, said } = KINDS[item.kind];
              return (
                <li key={`${item.kind}:${item.link}:${item.created_at}`}>
                  <Link to={item.link}>
                    <i className={`activity-icon is-${item.kind}`}>
                      <Icon aria-hidden="true" size={18} />
                    </i>
                    <span>
                      <small>{said}</small>
                      {item.title ? <strong>{plain(item.title)}</strong> : null}
                      {item.text ? <q>{plain(item.text)}</q> : null}
                    </span>
                    <time dateTime={item.created_at}>
                      {new Date(item.created_at).toLocaleTimeString('uk-UA', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </time>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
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
    </>
  );
}
