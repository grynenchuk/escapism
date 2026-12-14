import { useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { Link, useParams } from 'react-router';

import { useMe } from '@/features/auth/session';
import { FollowButton } from '@/features/follows/FollowButton';
import { Avatar } from '@/features/shell/AppShell';
import { api, unwrap } from '@/shared/api/client';
import { ApiError } from '@/shared/api/errors';
import { ErrorState } from '@/shared/components/ErrorState';
import { Loader } from '@/shared/components/Loader';

import '@/pages/reader/reader.css';
import './author.css';
import { AuthorWorks } from './AuthorWorks';

/**
 * The author's page: an editorial header with the name first, then the author's works with search,
 * rubric filter, sort and a choice of tiles or feed. Everything is read from one author request.
 */
export function AuthorPage() {
  const { slug = '' } = useParams();
  const me = useMe().data;
  const query = useQuery({
    queryKey: ['author', slug],
    queryFn: () => unwrap(api.GET('/api/v1/authors/{slug}', { params: { path: { slug } } })),
    retry: (count, error) => !(error instanceof ApiError && error.status === 404) && count < 2,
  });

  if (query.isPending)
    return (
      <div className="reader-page reader-reading">
        <Loader full label="Завантажуємо сторінку автора…" />
      </div>
    );

  if (query.isError) {
    const missing = query.error instanceof ApiError && query.error.status === 404;
    return (
      <div className="reader-page reader-reading">
        {missing ? (
          <ErrorState
            title="Такого автора немає"
            text="Можливо, посилання застаріло або профіль закритий."
            back={{ to: '/read', label: 'До каталогу' }}
          />
        ) : (
          <ErrorState
            title="Сторінка автора не відкрилась"
            onRetry={() => void query.refetch()}
            back={{ to: '/read', label: 'До каталогу' }}
          />
        )}
      </div>
    );
  }

  const author = query.data;
  const isOwnPage = me?.slug === slug;

  return (
    <div className="reader-page reader-reading author-page">
      <title>{`${author.alias} · Escapism`}</title>
      <nav aria-label="Навігація сторінкою" className="author-crumbs">
        <ol>
          <li>
            <Link to="/read">Каталог</Link>
            <ChevronRight aria-hidden="true" size={14} />
          </li>
          <li aria-current="page">{author.alias}</li>
        </ol>
      </nav>

      <header className="author-hero">
        <Avatar name={author.alias} size="lg" />
        <div className="author-hero-text">
          <p className="reader-kicker">Автор</p>
          <h1>{author.alias}</h1>
          <p className="author-count">
            {author.works.total} {worksWord(author.works.total)} · {author.followers}{' '}
            {followersWord(author.followers)}
          </p>
          <div className="author-actions">
            {me && !isOwnPage ? <FollowButton slug={slug} following={author.following} /> : null}
            {!me ? (
              <Link className="author-follow-guest" to="/sign-in">
                Увійди, щоб стежити за автором
              </Link>
            ) : null}
          </div>
        </div>
      </header>

      <AuthorWorks slug={slug} categories={author.categories} initial={author.works} />
    </div>
  );
}

function worksWord(count: number): string {
  const last = count % 10;
  const teen = count % 100 >= 11 && count % 100 <= 14;
  if (teen) return 'творів';
  if (last === 1) return 'твір';
  if (last >= 2 && last <= 4) return 'твори';
  return 'творів';
}

function followersWord(count: number): string {
  const last = count % 10;
  const teen = count % 100 >= 11 && count % 100 <= 14;
  if (!teen && last === 1) return 'підписник';
  if (!teen && last >= 2 && last <= 4) return 'підписники';
  return 'підписників';
}
