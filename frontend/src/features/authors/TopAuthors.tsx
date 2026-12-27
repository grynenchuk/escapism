import './top-authors.css';

import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';

import { useMe } from '@/features/auth/session';
import { UserBadge } from '@/features/economy/Cosmetics';
import { FollowButton } from '@/features/follows/FollowButton';
import { Avatar } from '@/features/shell/AppShell';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { plural } from '@/shared/lib/plural';

type TopAuthor = components['schemas']['TopAuthorOut'];

export function useTopAuthors(limit: number) {
  return useQuery({
    queryKey: ['people', 'top', limit],
    queryFn: () => unwrap(api.GET('/api/v1/people/top', { params: { query: { limit } } })),
  });
}

const number = (value: number) => value.toLocaleString('uk-UA');

/** Authors in the order of the ranking. `follow` adds the button to those signed in. */
export function TopList({ authors, follow = false }: { authors: TopAuthor[]; follow?: boolean }) {
  const me = useMe().data;
  return (
    <ol className="ta-list">
      {authors.map((author, at) => (
        <li key={author.slug} className="ta-row">
          <span className="ta-place">{at + 1}</span>
          <Avatar name={author.alias} appearance={author.appearance} />
          <Link to={`/authors/${author.slug}`} className="ta-name">
            <span>
              {author.alias}
              <UserBadge appearance={author.appearance} />
            </span>
            <small>
              {number(author.likes)} {plural(author.likes, 'вподобання', 'вподобання', 'вподобань')}{' '}
              · {number(author.followers)}{' '}
              {plural(author.followers, 'підписник', 'підписники', 'підписників')}
            </small>
          </Link>
          {follow && me && me.slug !== author.slug ? (
            <FollowButton slug={author.slug} following={author.following} compact />
          ) : null}
        </li>
      ))}
    </ol>
  );
}

/** The first five, for the home pages. An extra there: without an answer it takes no place at all. */
export function TopAuthorsBlock({ className = '' }: { className?: string }) {
  const authors = useTopAuthors(5).data;
  if (!authors?.length) return null;
  return (
    <section className={`ta-block ${className}`} aria-labelledby="top-authors-title">
      <header>
        <h2 id="top-authors-title">Топ авторів</h2>
        <Link to="/top-authors">Увесь топ 100</Link>
      </header>
      <TopList authors={authors} />
    </section>
  );
}
