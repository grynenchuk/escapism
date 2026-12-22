import './outcome.css';

import { Medal, Sparkles, Trophy } from 'lucide-react';
import { Link } from 'react-router';

import { UserBadge } from '@/features/economy/Cosmetics';
import { Avatar } from '@/features/shell/AppShell';
import type { components } from '@/shared/api/schema';
import { plural } from '@/shared/lib/plural';

import { hasJury } from './judging';

export type Outcome = components['schemas']['ContestSummary'];

const many = (count: number, one: string, few: string, lots: string) =>
  `${String(count)} ${plural(count, one, few, lots)}`;

/** How a contest ended: who won with what, who judged, and how many took part. */
export function OutcomeCard({ outcome }: { outcome: Outcome }) {
  const { winners, judges, judging } = outcome;
  const score = (value: number) =>
    hasJury(judging)
      ? `${value.toLocaleString('uk-UA')} зі 100`
      : many(value, 'бал', 'бали', 'балів');
  const read = many(outcome.ballots_count, 'бюлетень', 'бюлетені', 'бюлетенів');
  return (
    <section className="outcome" aria-label={`Підсумки конкурсу «${outcome.title}»`}>
      <header className="outcome-head">
        <span className="outcome-cup" aria-hidden="true">
          <Trophy size={26} />
        </span>
        <p>
          <small>Конкурс завершено</small>
          <Link to={`/contests/${outcome.slug}`}>{outcome.title}</Link>
        </p>
        <Sparkles className="outcome-sparks" aria-hidden="true" size={22} />
      </header>
      {winners.length ? (
        <ol className="outcome-winners">
          {winners.map((winner, at) => (
            <li key={`${winner.award}-${winner.work}-${String(at)}`} data-place={winner.place}>
              <span className="outcome-award">
                <Medal aria-hidden="true" size={15} />
                {winner.award}
              </span>
              {winner.author ? (
                <span className="outcome-face" aria-hidden="true">
                  <Avatar name={winner.author.alias} appearance={winner.author.appearance} />
                </span>
              ) : null}
              {winner.author ? (
                <span className="outcome-who">
                  <Link to={`/authors/${winner.author.slug}`}>{winner.author.alias}</Link>
                  <UserBadge appearance={winner.author.appearance} size={14} />
                </span>
              ) : null}
              <span className="outcome-work">«{winner.work}»</span>
              <span className="outcome-score">{score(winner.points)}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="outcome-none">Переможців цього разу немає.</p>
      )}
      <p className="outcome-judges">
        {judges.length ? (
          <>
            {judging === 'mixed' ? 'Судили читачі й журі: ' : 'Судили: '}
            {judges.map((judge, at) => (
              <span key={judge.slug}>
                {at ? ', ' : ''}
                <Link to={`/authors/${judge.slug}`}>{judge.alias}</Link>
                <UserBadge appearance={judge.appearance} size={14} />
              </span>
            ))}
          </>
        ) : (
          `Переможців визначили читачі: ${read}.`
        )}
      </p>
      <p className="outcome-foot">
        <span>
          {many(outcome.participants, 'учасник', 'учасники', 'учасників')} ·{' '}
          {many(outcome.works, 'твір', 'твори', 'творів')}
        </span>
        <Link to={`/contests/${outcome.slug}`}>Усі результати</Link>
      </p>
    </section>
  );
}
