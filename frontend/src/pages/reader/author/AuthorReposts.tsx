import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Repeat2 } from 'lucide-react';
import { useState } from 'react';
import { useLocation } from 'react-router';

import { api, unwrap } from '@/shared/api/client';
import { ErrorState } from '@/shared/components/ErrorState';
import { Skeleton } from '@/shared/components/Loader';
import { MoreOnScroll } from '@/shared/components/MoreOnScroll';

import { AuthorWork } from './AuthorWork';
import { type Peek, WorkPeek } from './WorkPeek';

const PAGE_SIZE = 12;
/** The most the API gives at once. */
const MOST = 100;

/** Works by others that the person shares on their page, each under its real author's name. */
export function AuthorReposts({ slug, mine }: { slug: string; mine: boolean }) {
  const location = useLocation();
  const origin = { from: location.pathname + location.search };
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [peeked, setPeeked] = useState<Peek | null>(null);
  const works = useQuery({
    queryKey: ['author-reposts', slug, limit],
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/authors/{slug}/reposts', {
          params: { path: { slug }, query: { limit } },
        }),
      ),
    placeholderData: keepPreviousData,
  });
  const page = works.data;

  return (
    <section className="author-works" aria-labelledby="author-reposts-title">
      <header className="author-head">
        <h2 id="author-reposts-title">
          Поширене <em>чужі слова, що відгукнулись</em>
        </h2>
      </header>
      {works.isPending ? (
        <Skeleton variant="card" count={2} label="Завантажуємо поширене…" />
      ) : null}
      {works.isError && !page ? (
        <ErrorState
          compact
          title="Поширене не завантажилось"
          onRetry={() => void works.refetch()}
        />
      ) : null}
      {page?.items.length === 0 ? (
        <div className="sp-empty">
          <Repeat2 aria-hidden="true" size={36} />
          <p>
            {mine
              ? 'Натисни «Поширити» на творі іншого автора, і він з’явиться тут.'
              : 'Поширених творів поки немає.'}
          </p>
        </div>
      ) : null}
      {page?.items.length ? (
        <div className="author-tiles" aria-busy={works.isFetching}>
          {page.items.map((work) => (
            <AuthorWork
              key={work.id}
              work={work}
              tile
              state={origin}
              showAuthor
              onPeek={() => {
                setPeeked({ work, talk: false });
              }}
              onDiscuss={() => {
                setPeeked({ work, talk: true });
              }}
            />
          ))}
        </div>
      ) : null}
      {page && page.items.length < Math.min(page.total, MOST) ? (
        <MoreOnScroll
          busy={works.isFetching}
          failed={works.isError}
          onMore={() => {
            setLimit((current) => Math.min(current + PAGE_SIZE, MOST));
          }}
        />
      ) : null}
      {peeked ? (
        <WorkPeek
          peek={peeked}
          works={page?.items}
          state={origin}
          showAuthor
          onClose={() => {
            setPeeked(null);
          }}
        />
      ) : null}
    </section>
  );
}
