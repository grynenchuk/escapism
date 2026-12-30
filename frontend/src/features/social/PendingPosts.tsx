import { useMe } from '@/features/auth/session';
import { UserBadge } from '@/features/economy/Cosmetics';
import { Avatar } from '@/features/shell/AppShell';
import { NotSent } from '@/shared/components/NotSent';
import { RichText } from '@/shared/components/RichText';
import { plain } from '@/shared/lib/rich';

import type { usePendingPosts } from './social';

/** One's own comments that the server has not accepted yet: the words only, there is nothing to do to them. */
export function PendingPosts({ posts }: { posts: ReturnType<typeof usePendingPosts> }) {
  const me = useMe().data;
  if (!me) return null;
  return posts.map((item) => (
    <article key={item.id} className="sp-post" aria-label={`${me.alias}, щойно`}>
      <div className="sp-post-side">
        <Avatar name={me.alias} appearance={me.appearance} />
      </div>
      <div className="sp-post-main">
        <header className="sp-post-head">
          <span className="sp-post-name">
            {me.alias}
            <UserBadge appearance={me.appearance} />
          </span>
          <span className="sp-post-handle">@{me.slug}</span>
          <span className="sp-post-time">щойно</span>
        </header>
        {item.variables.quote ? (
          <blockquote className="sp-quote">{plain(item.variables.quote)}</blockquote>
        ) : null}
        <p className="sp-post-body">
          <RichText text={item.variables.body} mentions tags />
        </p>
        {item.failed ? <NotSent item={item} /> : <div className="sp-post-soon" />}
      </div>
    </article>
  ));
}
