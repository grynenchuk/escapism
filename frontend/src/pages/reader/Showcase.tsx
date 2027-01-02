import './showcase.css';

import { Award, Heart, Star } from 'lucide-react';
import { Link } from 'react-router';

import { UserBadge } from '@/features/economy/Cosmetics';
import { Avatar } from '@/features/shell/AppShell';
import { useSeen } from '@/features/tracking/seen';
import type { components } from '@/shared/api/schema';
import { RichPreview } from '@/shared/components/RichText';

import { Leaf } from './Leaf';

/* What readers and editors put forward. None of these places can be bought. */

type Work = components['schemas']['WorkCard'];

export function DayCard({ work, label }: { work: Work; label: string }) {
  const text = work.summary || work.excerpt;
  const seen = useSeen(work.id);
  return (
    <article ref={seen} className="rh-day" aria-label={label}>
      <Leaf work={work} className="rh-day-leaf" />
      <div className="rh-day-text">
        <p className="rh-day-label">
          <Star aria-hidden="true" size={15} /> {label}
        </p>
        <h2>
          <Link to={`/works/${work.slug}`} className="rh-cover-link">
            {work.title}
          </Link>
        </h2>
        {text ? (
          <p className="rh-day-opening">
            <RichPreview text={text} />
          </p>
        ) : null}
        <Author work={work} />
      </div>
    </article>
  );
}

/** Beside the work of the day the work of the week is a quieter line. */
export function WeekCard({ work }: { work: Work }) {
  return (
    <article className="rh-week" aria-label="Твір тижня">
      <Leaf work={work} className="rh-week-leaf" />
      <div>
        <p className="rh-day-label">
          <Award aria-hidden="true" size={15} /> Твір тижня
        </p>
        <h2>
          <Link to={`/works/${work.slug}`} className="rh-cover-link">
            {work.title}
          </Link>
        </h2>
        <Author work={work} />
      </div>
    </article>
  );
}

function Author({ work }: { work: Work }) {
  return (
    <p className="rh-day-author">
      <Avatar name={work.author.alias} size="sm" appearance={work.author.appearance} />
      <Link to={`/authors/${work.author.slug}`}>{work.author.alias}</Link>
      <UserBadge appearance={work.author.appearance} />
      <span>· {work.minutes} хв</span>
    </p>
  );
}

type Recognised = components['schemas']['RecognisedWork'][];

/** Works many readers liked or the editors chose; the server shows others every day. */
export function RecognisedShelf({ items }: { items: Recognised }) {
  return <Shelf id="known-title" title="Визнані твори" note="читачами й редакцією" items={items} />;
}

/** What readers have responded to most since the beginning. */
export function TopShelf({ items }: { items: Recognised }) {
  return <Shelf id="top-title" title="Найкращі твори" note="за весь час" items={items} />;
}

function Shelf({
  id,
  title,
  note,
  items,
}: {
  id: string;
  title: string;
  note: string;
  items: Recognised;
}) {
  if (!items.length) return null;
  return (
    <section className="rh-known" aria-labelledby={id}>
      <header className="rh-head">
        <h2 id={id}>
          {title} <em>{note}</em>
        </h2>
      </header>
      <ul>
        {items.map(({ work, likes, chosen }) => (
          <li key={work.id}>
            <Leaf work={work} className="rh-known-leaf" />
            <div>
              <Link to={`/works/${work.slug}`} className="rh-cover-link">
                {work.title}
              </Link>
              <span>
                {work.author.alias}
                {work.category ? <i> · {work.category.label}</i> : null}
              </span>
              {chosen ? (
                <small>Вибір редакції</small>
              ) : likes === 0 ? null : (
                <small className="rh-known-likes" aria-label={`Подобається: ${String(likes)}`}>
                  <Heart aria-hidden="true" size={13} fill="currentColor" />
                  {likes}
                </small>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
