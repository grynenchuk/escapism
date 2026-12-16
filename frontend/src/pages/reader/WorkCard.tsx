import { ArrowRight, Clock, Send } from 'lucide-react';
import { Link } from 'react-router';

import { UserBadge } from '@/features/economy/Cosmetics';
import type { components } from '@/shared/api/schema';

type Work = components['schemas']['WorkCard'];

/**
 * One work in a list: the opening lines set in the reading face, so a card reads like the first page of
 * the text. The whole card opens the work; the author's name stays its own link.
 */
export function WorkCard({
  work,
  showAuthor = true,
  to = `/works/${work.slug}`,
}: {
  work: Work;
  showAuthor?: boolean;
  /** Where the card opens; the catalogue opens the text in place of the cards. */
  to?: string;
}) {
  const opening = work.excerpt || work.summary;
  return (
    <article className="reader-work-card">
      <p className="reader-kicker">{work.category?.label ?? work.format}</p>
      <h2>
        <Link to={to} preventScrollReset className="reader-work-link">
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
        <Link
          to={`/community?share=${encodeURIComponent(work.slug)}`}
          className="reader-work-share"
          aria-label={`Поділитися твором «${work.title}» в історії`}
        >
          <Send aria-hidden="true" size={14} />
          <span>В історію</span>
        </Link>
        <span className="reader-work-cue" aria-hidden="true">
          Читати <ArrowRight size={14} />
        </span>
      </footer>
    </article>
  );
}
