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

/** Everyone who has been the author of the week, the latest first. */
export function WeekAuthors() {
  const authors = useQuery({
    queryKey: ['spotlight', 'authors'],
    queryFn: () => unwrap(api.GET('/api/v1/spotlight/authors')),
  });

  if (authors.isPending) return <Skeleton variant="row" count={5} label="Згадуємо переможців…" />;
  if (authors.isError) {
    return (
      <ErrorState compact title="Список не завантажився" onRetry={() => void authors.refetch()} />
    );
  }
  if (!authors.data.length) {
    return (
      <Empty title="Авторів тижня ще не було">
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
