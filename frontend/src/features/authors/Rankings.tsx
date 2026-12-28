import './top-authors.css';

import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';

import { UserBadge } from '@/features/economy/Cosmetics';
import { Avatar } from '@/features/shell/AppShell';
import { api, unwrap } from '@/shared/api/client';
import { ErrorState } from '@/shared/components/ErrorState';
import { Empty } from '@/shared/components/Listing';
import { Skeleton } from '@/shared/components/Loader';
import { MoreOnScroll } from '@/shared/components/MoreOnScroll';

const AT_ONCE = 50;
const DAY = new Intl.DateTimeFormat('uk-UA', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

/** Every published work, the most liked first: the whole ranking, a page at a time. */
export function TopWorks() {
  const works = useInfiniteQuery({
    queryKey: ['works', 'ranking'],
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET('/api/v1/works', {
          params: { query: { sort: 'popular', limit: AT_ONCE, offset: pageParam } },
        }),
      ),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const got = pages.reduce((sum, page) => sum + page.items.length, 0);
      return last.items.length && got < last.total ? got : undefined;
    },
  });
  const all = works.data?.pages.flatMap((page) => page.items) ?? [];

  if (works.isPending) return <Skeleton variant="row" count={8} label="Рахуємо вподобання…" />;
  if (!all.length) {
    return works.isError ? (
      <ErrorState compact title="Рейтинг не завантажився" onRetry={() => void works.refetch()} />
    ) : (
      <Empty title="Творів ще немає">
        <p>Рейтинг зʼявиться разом із першими творами.</p>
      </Empty>
    );
  }
  return (
    <>
      <ol className="ta-list">
        {all.map((work, at) => (
          <li key={work.id} className="ta-row">
            <span className="ta-place">{at + 1}</span>
            <Link to={`/works/${work.slug}`} className="ta-name">
              <span>{work.title || 'Без назви'}</span>
              <small>
                {work.author.alias} · вподобань: {work.like_count}
              </small>
            </Link>
          </li>
        ))}
      </ol>
      {works.hasNextPage ? (
        <MoreOnScroll
          busy={works.isFetchingNextPage}
          failed={works.isFetchNextPageError}
          onMore={() => works.fetchNextPage()}
        />
      ) : null}
    </>
  );
}

const PEOPLE = {
  authors: { path: '/api/v1/spotlight/authors', none: 'Авторів тижня ще не було' },
  voices: { path: '/api/v1/spotlight/voices', none: 'Нових голосів ще не було' },
} as const;

/** Everyone who has been the author of the week, or the new voice, the latest first. */
export function WeekPeople({ kind }: { kind: keyof typeof PEOPLE }) {
  const { path, none } = PEOPLE[kind];
  const authors = useQuery({
    queryKey: ['spotlight', kind],
    queryFn: () => unwrap(api.GET(path)),
  });

  if (authors.isPending) return <Skeleton variant="row" count={5} label="Згадуємо переможців…" />;
  if (authors.isError) {
    return (
      <ErrorState compact title="Список не завантажився" onRetry={() => void authors.refetch()} />
    );
  }
  if (!authors.data.length) {
    return (
      <Empty title={none}>
        <p>Перший зʼявиться, щойно читачі когось вподобають.</p>
      </Empty>
    );
  }
  return (
    <ul className="ta-list">
      {authors.data.map(({ week, author }) => (
        <li key={week} className="ta-row">
          <Avatar name={author.alias} appearance={author.appearance} />
          <Link to={`/authors/${author.slug}`} className="ta-name">
            <span>
              {author.alias}
              <UserBadge appearance={author.appearance} />
            </span>
            <small>тиждень з {DAY.format(new Date(`${week}T00:00:00Z`))}</small>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Every work of the day, or of the week, so far. */
export function WorkWinners({ kind }: { kind: 'day' | 'week' }) {
  const winners = useQuery({
    queryKey: ['showcase', 'winners', kind],
    queryFn: () => unwrap(api.GET('/api/v1/showcase/winners', { params: { query: { kind } } })),
  });

  if (winners.isPending) return <Skeleton variant="row" count={5} label="Згадуємо переможців…" />;
  if (winners.isError) {
    return (
      <ErrorState compact title="Список не завантажився" onRetry={() => void winners.refetch()} />
    );
  }
  if (!winners.data.length) {
    return (
      <Empty title="Переможців ще не було">
        <p>Перший зʼявиться, щойно читачі щось вподобають.</p>
      </Empty>
    );
  }
  return (
    <ul className="ta-list">
      {winners.data.map(({ starts, work }) => (
        <li key={starts} className="ta-row">
          <Avatar name={work.author.alias} appearance={work.author.appearance} />
          <Link to={`/works/${work.slug}`} className="ta-name">
            <span>{work.title || 'Без назви'}</span>
            <small>
              {work.author.alias} · {kind === 'week' ? 'тиждень з ' : ''}
              {DAY.format(new Date(`${starts}T00:00:00Z`))}
            </small>
          </Link>
        </li>
      ))}
    </ul>
  );
}
