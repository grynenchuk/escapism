import { useQuery } from '@tanstack/react-query';
import { LayoutGrid, List } from 'lucide-react';
import type { CSSProperties } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';

import { useMe } from '@/features/auth/session';
import { FollowButton } from '@/features/follows/FollowButton';
import { Avatar, hue } from '@/features/shell/AppShell';
import { api, unwrap } from '@/shared/api/client';

import './reader.css';
import { WorkCard } from './WorkCard';
import { WorkReading } from './WorkReading';

export { WorkReading };
import { Loader } from '@/shared/components/Loader';
import { ErrorState } from '@/shared/components/ErrorState';

export function WorkPage() {
  const { slug = '' } = useParams();
  return (
    <div className="reader-page reader-reading">
      <WorkReading slug={slug} back="/read" />
    </div>
  );
}

export function ChapterPage() {
  const { slug = '', position = '' } = useParams();
  const chapterNumber = Number(position);
  const query = useQuery({
    queryKey: ['chapter', slug, chapterNumber],
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/works/{slug}/chapters/{position}', {
          params: { path: { slug, position: chapterNumber } },
        }),
      ),
    enabled: Number.isInteger(chapterNumber) && chapterNumber > 0,
  });

  if (!Number.isInteger(chapterNumber) || chapterNumber <= 0)
    return (
      <div className="reader-page reader-reading">
        <ErrorState
          title="Такого розділу немає"
          text="Перевір посилання або обери розділ у змісті твору."
          back={{ to: `/works/${slug}`, label: 'До твору' }}
        />
      </div>
    );
  if (query.isPending)
    return (
      <div className="reader-page reader-reading">
        <Loader full label="Відкриваємо розділ…" />
      </div>
    );
  if (query.isError)
    return (
      <div className="reader-page reader-reading">
        <ErrorState
          title="Розділ не відкрився"
          onRetry={() => void query.refetch()}
          back={{ to: `/works/${slug}`, label: 'До твору' }}
        />
      </div>
    );

  return (
    <div className="reader-page reader-reading">
      <Link className="reader-back" to={`/works/${slug}`}>
        ← До змісту
      </Link>
      <header>
        <p className="reader-kicker">РОЗДІЛ {query.data.position}</p>
        <h1>{query.data.title}</h1>
      </header>
      <article className="reader-prose">{query.data.body}</article>
      <Link className="reader-back" to={`/works/${slug}`}>
        До змісту твору →
      </Link>
    </div>
  );
}

const FORMAT_LABEL = { post: 'Допис', article: 'Стаття', book: 'Книжка' } as const;

/** The author's page: a profile header, then the works as tiles (default) or as a feed. */
export function AuthorPage() {
  const { slug = '' } = useParams();
  const me = useMe().data;
  const [params, setParams] = useSearchParams();
  const view = params.get('view') === 'feed' ? 'feed' : 'tiles';
  const query = useQuery({
    queryKey: ['author', slug],
    queryFn: () => unwrap(api.GET('/api/v1/authors/{slug}', { params: { path: { slug } } })),
  });

  if (query.isPending)
    return (
      <div className="reader-page reader-reading">
        <Loader full label="Завантажуємо сторінку автора…" />
      </div>
    );
  if (query.isError)
    return (
      <div className="reader-page reader-reading">
        <ErrorState
          title="Сторінка автора не відкрилась"
          onRetry={() => void query.refetch()}
          back={{ to: '/read', label: 'До каталогу' }}
        />
      </div>
    );

  const { alias, works } = query.data;
  const setView = (next: 'tiles' | 'feed') => {
    setParams(next === 'feed' ? { view: 'feed' } : {}, { replace: true, preventScrollReset: true });
  };

  return (
    <div className="reader-page reader-reading author-page">
      <Link className="reader-back" to="/read">
        ← До каталогу
      </Link>
      <header className="author-head">
        <Avatar name={alias} size="lg" />
        <div>
          <p className="reader-kicker">АВТОР</p>
          <h1>{alias}</h1>
          <p className="author-count">
            Творів: {works.total} · Підписників: {query.data.followers}
          </p>
          {me && me.slug !== slug ? (
            <FollowButton slug={slug} following={query.data.following} />
          ) : null}
          {!me ? (
            <Link className="author-follow-guest" to="/sign-in">
              Увійди, щоб стежити за автором
            </Link>
          ) : null}
        </div>
      </header>
      {works.items.length === 0 ? (
        <p>Автор поки не має опублікованих творів.</p>
      ) : (
        <>
          <div className="author-views" role="group" aria-label="Вигляд сторінки">
            <button
              type="button"
              aria-pressed={view === 'tiles'}
              onClick={() => {
                setView('tiles');
              }}
            >
              <LayoutGrid aria-hidden="true" size={16} /> Плитка
            </button>
            <button
              type="button"
              aria-pressed={view === 'feed'}
              onClick={() => {
                setView('feed');
              }}
            >
              <List aria-hidden="true" size={16} /> Стрічка
            </button>
          </div>
          {view === 'tiles' ? (
            <div className="author-tiles">
              {works.items.map((work) => (
                <Link
                  key={work.id}
                  to={`/works/${work.slug}`}
                  className="author-tile"
                  style={{ '--h': hue(work.slug) } as CSSProperties}
                >
                  <span>{work.title}</span>
                  <small>{FORMAT_LABEL[work.format]}</small>
                </Link>
              ))}
            </div>
          ) : (
            <div className="author-feed">
              {works.items.map((work) => (
                <WorkCard key={work.id} work={work} showAuthor={false} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
