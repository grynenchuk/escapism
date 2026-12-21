import { ArrowRight, Clock, Eye, Pin, Send } from 'lucide-react';
import { Link } from 'react-router';

import { UserBadge } from '@/features/economy/Cosmetics';
import { ShareToStory } from '@/features/stories/ShareToStory';
import type { components } from '@/shared/api/schema';
import { Picture } from '@/shared/components/Picture';

type Work = components['schemas']['WorkCard'];

/**
 * One work in a list: the opening lines set in the reading face, so a card reads like the first page of
 * the text. The whole card opens the work; the author's name stays its own link.
 */
export function WorkCard({
  work,
  showAuthor = true,
  showPinned = false,
  to = `/works/${work.slug}`,
  state,
}: {
  work: Work;
  showAuthor?: boolean;
  /** Pins are a matter of the author's own page. */
  showPinned?: boolean;
  /** Where the card opens; the catalogue opens the text in place of the cards. */
  to?: string;
  /** Passed along with the link, so the work knows where it was opened from. */
  state?: unknown;
}) {
  const opening = work.excerpt || work.summary;
  return (
    <article className="reader-work-card">
      <Picture className="work-card-picture" src={work.cover_url} />
      <p className="reader-kicker">
        {showPinned && work.pinned ? (
          <span className="work-pinned">
            <Pin aria-hidden="true" size={12} /> Закріплено ·{' '}
          </span>
        ) : null}
        {work.category?.label ?? work.format}
      </p>
      <h2>
        <Link to={to} state={state} preventScrollReset className="reader-work-link">
          {work.title}
        </Link>
      </h2>
      {opening ? <p className="reader-work-opening">{opening}</p> : null}
      <footer>
        {showAuthor ? (
          <Link to={`/authors/${work.author.slug}`} className="reader-work-author">
            {work.author.alias}
            <UserBadge appearance={work.author.appearance} size={14} />
          </Link>
        ) : null}
        <span className="reader-work-time">
          <Clock aria-hidden="true" size={14} />
          {work.minutes} хв
        </span>
        <span className="reader-work-time" title="Перегляди">
          <Eye role="img" aria-label="Перегляди" size={14} />
          {work.view_count}
        </span>
        <ShareToStory
          work={work}
          className="reader-work-share"
          label={`Поділитися твором «${work.title}» в історії`}
        >
          <Send aria-hidden="true" size={14} />
          <span>В історію</span>
        </ShareToStory>
        <span className="reader-work-cue" aria-hidden="true">
          Читати <ArrowRight size={14} />
        </span>
      </footer>
    </article>
  );
}
