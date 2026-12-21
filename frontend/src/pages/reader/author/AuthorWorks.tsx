import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { LayoutGrid, List, Pin } from 'lucide-react';
import type { CSSProperties } from 'react';
import { useEffect, useEffectEvent, useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import { hue } from '@/features/shell/AppShell';
import { SearchField } from '@/shared/components/SearchField';
import { api, unwrap } from '@/shared/api/client';
import { ErrorState } from '@/shared/components/ErrorState';
import { Skeleton } from '@/shared/components/Loader';
import type { components } from '@/shared/api/schema';

import { WorkCard } from '../WorkCard';

type Category = components['schemas']['CategoryOut'];
type Page = components['schemas']['AuthorPage']['works'];

const PAGE_SIZE = 12;
const FORMAT_LABEL = { post: 'Допис', article: 'Стаття', book: 'Книжка' } as const;
const DATE = new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'long', year: 'numeric' });

/**
 * The works of one author. Search, rubric, sort and the view live in the URL, so a filtered view can be
 * shared and survives a reload. The first page arrives with the author; the rest is fetched on demand.
 */
export function AuthorWorks({
  slug,
  categories,
  initial,
}: {
  slug: string;
  categories: Category[];
  initial: Page;
}) {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const rubric = params.get('rubric') ?? '';
  const sort = params.get('sort') === 'oldest' ? 'oldest' : 'newest';
  const view = params.get('view') === 'feed' ? 'feed' : 'tiles';
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [term, setTerm] = useState(q);
  const [seen, setSeen] = useState(q);
  // The address changed on its own ("back", or the filters were reset): the field follows it.
  if (seen !== q) {
    setSeen(q);
    if (term.trim() !== q) setTerm(q);
  }

  const filtered = q !== '' || rubric !== '' || sort !== 'newest';
  // The first request with no filters and the default page size is the one the author already sent.
  const useInitial = !filtered && limit === PAGE_SIZE;
  const works = useQuery({
    queryKey: ['author-works', slug, { q, rubric, sort, limit }],
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/authors/{slug}', {
          params: {
            path: { slug },
            query: {
              limit,
              ...(q ? { q } : {}),
              ...(rubric ? { category_id: rubric } : {}),
              sort,
            },
          },
        }),
      ).then((page) => page.works),
    initialData: useInitial ? initial : undefined,
    placeholderData: keepPreviousData,
    enabled: !useInitial,
  });

  const page: Page | undefined = useInitial ? initial : works.data;
  const update = (next: Record<string, string>) => {
    const copy = new URLSearchParams(params);
    for (const [key, value] of Object.entries(next)) {
      if (value) copy.set(key, value);
      else copy.delete(key);
    }
    setParams(copy, { replace: true, preventScrollReset: true });
    setLimit(PAGE_SIZE);
  };

  // Search as you type, after a short pause, so each keystroke is not a request.
  const search = useEffectEvent((next: string) => {
    update({ q: next });
  });
  useEffect(() => {
    const next = term.trim();
    if (next === q) return;
    const timer = window.setTimeout(
      () => {
        search(next);
      },
      next ? 300 : 0,
    );
    return () => {
      window.clearTimeout(timer);
    };
  }, [term, q]);

  if (initial.total === 0 && !filtered) {
    return <p className="author-empty">Автор поки не має опублікованих творів.</p>;
  }

  return (
    <section className="author-works" aria-labelledby="author-works-title">
      <div className="author-works-head">
        <h2 id="author-works-title">Твори</h2>
        <div className="segmented" role="group" aria-label="Вигляд сторінки">
          <button
            type="button"
            aria-pressed={view === 'tiles'}
            onClick={() => {
              update({ view: '' });
            }}
          >
            <LayoutGrid aria-hidden="true" size={16} /> Плитка
          </button>
          <button
            type="button"
            aria-pressed={view === 'feed'}
            onClick={() => {
              update({ view: 'feed' });
            }}
          >
            <List aria-hidden="true" size={16} /> Стрічка
          </button>
        </div>
      </div>

      <form
        className="author-search"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          update({ q: term.trim() });
        }}
      >
        <SearchField
          label="Пошук серед творів автора"
          placeholder="Пошук серед творів"
          value={term}
          onChange={setTerm}
        />
      </form>

      <div className="author-controls">
        {categories.length > 0 ? (
          <div className="author-rubrics" role="group" aria-label="Рубрики">
            <button
              type="button"
              aria-pressed={!rubric}
              onClick={() => {
                update({ rubric: '' });
              }}
            >
              Усі
            </button>
            {categories.map((category) => (
              <button
                key={category.id}
                type="button"
                aria-pressed={rubric === category.id}
                onClick={() => {
                  update({ rubric: category.id });
                }}
              >
                {category.label} <span>{category.work_count}</span>
              </button>
            ))}
          </div>
        ) : null}
        <label className="author-sort">
          <span>Сортування</span>
          <select
            value={sort}
            onChange={(event) => {
              update({ sort: event.target.value === 'oldest' ? 'oldest' : '' });
            }}
          >
            <option value="newest">Спочатку нові</option>
            <option value="oldest">Спочатку старі</option>
          </select>
        </label>
      </div>

      {works.isError && !page ? (
        <ErrorState compact title="Твори не завантажились" onRetry={() => void works.refetch()} />
      ) : null}
      {!page ? <Skeleton variant="card" count={3} label="Завантажуємо твори…" /> : null}

      {page && page.items.length === 0 ? (
        <div className="author-empty">
          <p>Нічого не знайшли за цими умовами.</p>
          <button
            type="button"
            onClick={() => {
              setTerm('');
              setParams(new URLSearchParams(view === 'feed' ? { view: 'feed' } : {}), {
                replace: true,
                preventScrollReset: true,
              });
            }}
          >
            Скинути фільтри
          </button>
        </div>
      ) : null}

      {page && page.items.length > 0 ? (
        <div
          className={view === 'tiles' ? 'author-tiles' : 'author-feed'}
          aria-busy={works.isFetching}
        >
          {view === 'tiles'
            ? page.items.map((work, at) => (
                <Link
                  key={work.id}
                  to={`/works/${work.slug}`}
                  // With nothing filtered out, the newest work opens the shelf, set larger.
                  className={`author-tile ${at === 0 && !filtered ? 'is-featured' : ''}`}
                  style={{ '--h': hue(work.slug) } as CSSProperties}
                >
                  {work.cover_url ? (
                    <img className="work-card-picture" src={work.cover_url} alt="" loading="lazy" />
                  ) : null}
                  {work.pinned ? <Pin aria-label="Закріплено" role="img" size={14} /> : null}
                  <span className="author-tile-kicker">
                    {at === 0 && !filtered ? 'Найновіше · ' : ''}
                    {work.category?.label ?? FORMAT_LABEL[work.format]}
                  </span>
                  <span className="author-tile-title">{work.title}</span>
                  {work.excerpt || work.summary ? (
                    <span className="author-tile-opening">{work.excerpt || work.summary}</span>
                  ) : null}
                  <small>
                    {DATE.format(new Date(work.published_at))} · {work.minutes} хв
                  </small>
                </Link>
              ))
            : page.items.map((work) => (
                <WorkCard key={work.id} work={work} showAuthor={false} showPinned />
              ))}
        </div>
      ) : null}

      {page && page.items.length < page.total ? (
        <div className="author-more">
          <button
            type="button"
            disabled={works.isFetching}
            onClick={() => {
              setLimit((current) => current + PAGE_SIZE);
            }}
          >
            {works.isFetching
              ? 'Завантажуємо…'
              : `Показати ще (${String(page.total - page.items.length)})`}
          </button>
        </div>
      ) : null}
    </section>
  );
}
