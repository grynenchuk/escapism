import './premium.css';

import { Megaphone } from 'lucide-react';
import { Link } from 'react-router';

import { useMe } from '@/features/auth/session';
import { UserBadge } from '@/features/economy/Cosmetics';
import { Avatar } from '@/features/shell/AppShell';
import { plain } from '@/shared/lib/rich';

import { usePromoted } from './api';

/** What others paid to show. Nothing at all when nobody has: it never takes empty room. */
export function PromotedShelf() {
  const me = useMe().data;
  const { data } = usePromoted();
  if (!data || (!data.posts.length && !data.works.length)) return null;
  return (
    <section className="pr-shelf" aria-label="Просуваються">
      <header>
        <h2>
          <Megaphone aria-hidden="true" size={16} /> Просуваються
        </h2>
        {me ? <Link to="/premium">Просунути своє</Link> : null}
      </header>
      <ul>
        {data.works.map((work) => (
          <li key={work.id}>
            <Avatar name={work.author.alias} size="sm" appearance={work.author.appearance} />
            <Link to={`/works/${work.slug}`}>
              <strong>{work.title}</strong>
              <small>
                {work.author.alias}
                <UserBadge appearance={work.author.appearance} size={14} />
              </small>
            </Link>
          </li>
        ))}
        {data.posts.map((post) => (
          <li key={post.id}>
            <Avatar name={post.author.alias} size="sm" appearance={post.author.appearance} />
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
