import { useQuery } from '@tanstack/react-query';
import { Heart, X } from 'lucide-react';
import { Link } from 'react-router';

import { UserBadge } from '@/features/economy/Cosmetics';
import { Avatar } from '@/features/shell/AppShell';
import { since } from '@/features/social/social';
import { api, unwrap } from '@/shared/api/client';
import { plural } from '@/shared/lib/plural';

/** Who saw a story. The server answers only those who manage it, so only they are offered this. */
export function StoryViews({ storyId, onClose }: { storyId: string; onClose: () => void }) {
  const views = useQuery({
    queryKey: ['story-views', storyId],
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/stories/{story_id}/views', { params: { path: { story_id: storyId } } }),
      ),
    // Someone may have looked since the last time.
    staleTime: 0,
  });
  const { viewers = [], closed = 0 } = views.data ?? {};
  const people = plural(closed, 'людина', 'людини', 'людей');

  return (
    <div className="st-drawer is-open">
      <section className="st-comments" aria-label="Перегляди">
        <header className="st-comments-head">
          <h2>Переглянули</h2>
          <button type="button" aria-label="Згорнути перегляди" onClick={onClose}>
            <X aria-hidden="true" size={18} />
          </button>
        </header>
        {views.isPending ? <p className="st-comments-note">Завантажуємо…</p> : null}
        {views.isError ? (
          <p className="st-comments-note" role="alert">
            {views.error.message}
          </p>
        ) : null}
        {views.data && !viewers.length && !closed ? (
          <p className="st-comments-note">Ще ніхто не заглядав.</p>
        ) : null}
        <ul>
          {viewers.map(({ author, viewed_at: at, liked }) => (
            <li key={author.slug} className="st-viewed">
              <Avatar name={author.alias} size="sm" appearance={author.appearance} />
              <Link to={`/authors/${author.slug}`}>{author.alias}</Link>
              <UserBadge appearance={author.appearance} size={14} />
              {liked ? (
                <Heart role="img" aria-label="Вподобано" size={14} fill="currentColor" />
              ) : null}
              {at ? <time dateTime={at}>{since(at)}</time> : null}
            </li>
          ))}
        </ul>
        {closed ? (
          <p className="st-comments-note">
            {viewers.length ? 'Ще ' : ''}
            {closed} {people} із закритим профілем
          </p>
        ) : null}
      </section>
    </div>
  );
}
