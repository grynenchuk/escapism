import './author-work.css';

import { ArrowRight, Clock, Eye, Pin } from 'lucide-react';
import { Link } from 'react-router';

import { RichPreview } from '@/shared/components/RichText';
import { UserBadge } from '@/features/economy/Cosmetics';
import { useSeen } from '@/features/tracking/seen';
import { WorkActions } from '@/features/works/WorkActions';
import { useShownViews } from '@/features/works/views';
import { BookFace } from '@/pages/public/BookFace';
import type { components } from '@/shared/api/schema';

import { Leaf } from '../Leaf';

type Work = components['schemas']['AuthorWorkCard'];

const FORMAT_LABEL = { post: 'Допис', article: 'Стаття', book: 'Книжка' } as const;
const DATE = new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'long', year: 'numeric' });
const MOST_TAGS = 3;

/**
 * One work on its author's page: a small cover and everything worth knowing before opening it. A click
 * on the card looks inside without leaving the page; "Читати" goes to the work itself.
 */
export function AuthorWork({
  work,
  tile,
  state,
  showAuthor = false,
  onPeek,
  onDiscuss,
}: {
  work: Work;
  /** In the grid a work is a framed card, in the feed a row between hairlines. */
  tile: boolean;
  /** Passed along with the links, so the work knows the way back. */
  state: unknown;
  /** For a work someone shares: whose it is. */
  showAuthor?: boolean;
  onPeek: () => void;
  /** Looks inside at the comments. */
  onDiscuss: () => void;
}) {
  const to = `/works/${work.slug}`;
  const opening = work.summary || work.excerpt;
  const seen = useSeen(work.id);
  const views = useShownViews(work);
  return (
    <article ref={seen} className={`author-work ${tile ? 'author-work-tile' : ''}`}>
      {work.format === 'book' ? (
        <BookFace work={work} className="author-work-face" />
      ) : (
        // The opening stands beside the cover, so a cover without a picture bears the title.
        <Leaf work={{ ...work, excerpt: '', summary: '' }} className="author-work-face" />
      )}
      <div className="author-work-text">
        <p className="author-work-kicker">
          {work.pinned && !showAuthor ? (
            <span className="author-work-pin">
              <Pin aria-hidden="true" size={13} /> Закріплено
            </span>
          ) : null}
          <span>{work.category?.label ?? FORMAT_LABEL[work.format]}</span>
          {work.format === 'book' && work.category ? <span>{FORMAT_LABEL.book}</span> : null}
        </p>
        <h3>
          <Link
            to={to}
            state={state}
            className="author-work-link"
            aria-haspopup="dialog"
            onClick={(event) => {
              // Ctrl, Shift or the middle button still open the work itself in a new tab or window.
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
              event.preventDefault();
              onPeek();
            }}
          >
            {work.title}
          </Link>
        </h3>
        {showAuthor ? (
          <Link to={`/authors/${work.author.slug}`} className="author-work-by">
            {work.author.alias}
            <UserBadge appearance={work.author.appearance} size={14} />
          </Link>
        ) : null}
        {opening ? (
          <p className="author-work-opening">
            <RichPreview text={opening} />
          </p>
        ) : null}
        {work.tags.length ? (
          <ul className="author-work-tags" aria-label="Теги">
            {work.tags.slice(0, MOST_TAGS).map((tag) => (
              <li key={tag}>#{tag}</li>
            ))}
          </ul>
        ) : null}
        <footer>
          <time dateTime={work.published_at}>{DATE.format(new Date(work.published_at))}</time>
          <span className="author-work-fact" title="Час читання">
            <Clock role="img" aria-label="Час читання" size={14} /> {work.minutes} хв
          </span>
          <span className="author-work-fact" title="Перегляди">
            <Eye role="img" aria-label="Перегляди" size={14} /> {views}
          </span>
          <Link
            to={to}
            state={state}
            className="author-work-read"
            aria-label={`Читати «${work.title}»`}
          >
            Читати <ArrowRight aria-hidden="true" size={15} />
          </Link>
        </footer>
      </div>
      <WorkActions work={work} onDiscuss={onDiscuss} />
    </article>
  );
}
