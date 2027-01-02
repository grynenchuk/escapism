import { Link } from 'react-router';

import { Skeleton } from '@/shared/components/Loader';

import { useContests } from './api';
import { CONTEST_GRID, ContestCard } from './ContestCard';
import { stateOf, timeLeft } from './labels';

/**
 * The running contests on a home page. A home page does not advertise emptiness: with nothing
 * running, only signed-in people see a line inviting them to start one.
 */
export function ContestBlock({
  signedIn = false,
  compact = false,
  className = '',
}: {
  signedIn?: boolean;
  /** Titles and terms only, for a narrow column. */
  compact?: boolean;
  className?: string;
}) {
  const query = useContests({}, 100);
  const running = (query.data?.pages.flatMap((page) => page.items) ?? [])
    .filter((contest) => contest.status === 'published' && contest.phase !== 'finished')
    .slice(0, 3);
  // Whoever is signed in always sees something here, so its place is kept.
  if (!query.isPending && !query.isSuccess) return null;
  if (query.isPending && !signedIn) return null;
  if (query.isSuccess && !running.length && !signedIn) return null;
  return (
    <section aria-labelledby="contests-block" className={`grid min-w-0 gap-4 ${className}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="contests-block" className="text-heading">
          Конкурси
        </h2>
        <Link to="/contests" className="font-medium text-margin">
          Усі конкурси
        </Link>
      </div>
      {query.isPending ? (
        <Skeleton variant={compact ? 'line' : 'card'} count={compact ? 2 : 3} />
      ) : running.length && compact ? (
        <ul className="contest-lines">
          {running.map((contest) => (
            <li key={contest.id}>
              <Link to={`/contests/${contest.slug}`}>
                <strong>{contest.title}</strong>
                <small>{[stateOf(contest), timeLeft(contest)].filter(Boolean).join(' · ')}</small>
              </Link>
            </li>
          ))}
        </ul>
      ) : running.length ? (
        <ul className={CONTEST_GRID}>
          {running.map((contest) => (
            <ContestCard key={contest.id} contest={contest} />
          ))}
        </ul>
      ) : (
        <p className="text-quiet">
          Зараз конкурсів немає.{' '}
          <Link to="/contests/new" className="font-medium text-margin underline">
            Створити свій
          </Link>
        </p>
      )}
    </section>
  );
}
