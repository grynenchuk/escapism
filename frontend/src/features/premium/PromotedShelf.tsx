import './premium.css';

import { Megaphone } from 'lucide-react';
import { Link } from 'react-router';

import { useWeekAuthor } from '@/features/auction/api';
import { useMe } from '@/features/auth/session';
import type { Appearance } from '@/features/economy/api';
import { UserBadge } from '@/features/economy/Cosmetics';
import { Avatar } from '@/features/shell/AppShell';
import { plain } from '@/shared/lib/rich';

import { canPromote, promotePath, usePromoted } from './api';

/** The face in its frame leads to the person's own page; the words beside it lead to what is shown. */
function Face({ person }: { person: { alias: string; slug: string; appearance?: Appearance } }) {
  return (
    <Link
      className="pr-face"
      to={`/authors/${person.slug}`}
      aria-label={`Профіль: ${person.alias}`}
    >
      <Avatar name={person.alias} size="sm" appearance={person.appearance} />
    </Link>
  );
}

/** Who won the auction of the week and what others paid to show. Nothing at all when there is neither. */
export function PromotedShelf() {
  const me = useMe().data;
  const { data } = usePromoted();
  const winner = useWeekAuthor().data?.winner;
  const posts = data?.posts ?? [];
  const works = data?.works ?? [];
  if (!winner && !posts.length && !works.length) return null;
  return (
    <section className="pr-shelf" aria-label="Просуваються">
      <header>
        <h2>
          <Megaphone aria-hidden="true" size={16} /> Просуваються
        </h2>
        {me ? (
          <nav aria-label="Як сюди потрапити">
            {canPromote(me) ? <Link to={promotePath(me.slug)}>Просунути своє</Link> : null}
            <Link to="/auction">Тиждень на видноті</Link>
          </nav>
        ) : null}
      </header>
      <ul>
        {winner ? (
          <li>
            <Face person={winner} />
            <Link to={`/authors/${winner.slug}`}>
              <strong>
                {winner.alias}
                <UserBadge appearance={winner.appearance} size={14} />
              </strong>
              <small>На видноті · аукціон</small>
            </Link>
          </li>
        ) : null}
        {works.map((work) => (
          <li key={work.id}>
            <Face person={work.author} />
            <Link to={`/works/${work.slug}`}>
              <strong>{work.title}</strong>
              <small>
                {work.author.alias}
                <UserBadge appearance={work.author.appearance} size={14} />
              </small>
            </Link>
          </li>
        ))}
        {posts.map((post) => (
          <li key={post.id}>
            <Face person={post.author} />
            <Link to={`/posts/${post.id}`}>
              <strong>{post.title ?? post.topic ?? plain(post.body).slice(0, 80)}</strong>
              <small>
                {post.author.alias}
                <UserBadge appearance={post.author.appearance} size={14} />
              </small>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
