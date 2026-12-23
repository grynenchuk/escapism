import './showcase.css';

import { Award, Star } from 'lucide-react';
import { Link } from 'react-router';

import { UserBadge } from '@/features/economy/Cosmetics';
import { Avatar } from '@/features/shell/AppShell';
import type { components } from '@/shared/api/schema';
import { RichPreview } from '@/shared/components/RichText';

import { Leaf } from './Leaf';

/* What readers and editors put forward. None of these places can be bought. */

type Work = components['schemas']['WorkCard'];

export function DayCard({ work, label }: { work: Work; label: string }) {
  const text = work.summary || work.excerpt;
  return (
    <article className="rh-day" aria-label={label}>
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

const PLURAL = new Intl.PluralRules('uk-UA');
const LIKES: Partial<Record<Intl.LDMLPluralRule, string>> = {
  one: 'вподобання',
  few: 'вподобання',
};

/** Works many readers liked or the editors chose; the server shows others every day. */
export function RecognisedShelf({ items }: { items: components['schemas']['RecognisedWork'][] }) {
  if (!items.length) return null;
  return (
    <section className="rh-known" aria-labelledby="known-title">
      <header className="rh-head">
        <h2 id="known-title">
          Визнані твори <em>читачами й редакцією</em>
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
              <span>{work.author.alias}</span>
              <small>
                {chosen
                  ? 'Вибір редакції'
                  : `${String(likes)} ${LIKES[PLURAL.select(likes)] ?? 'вподобань'}`}
              </small>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
