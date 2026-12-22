import './results.css';

import { UserBadge } from '@/features/economy/Cosmetics';
import { ErrorState } from '@/shared/components/ErrorState';
import { Empty } from '@/shared/components/Listing';
import { Skeleton } from '@/shared/components/Loader';
import { plural } from '@/shared/lib/plural';

import { useResults } from './api';
import { hasJury, MIXED_SHARES } from './judging';
import type { Contest } from './types';

const points = (count: number) => `${String(count)} ${plural(count, 'бал', 'бали', 'балів')}`;

export function ResultsBoard({
  slug,
  judging = 'readers',
}: {
  slug: string;
  judging?: Contest['judging'];
}) {
  const results = useResults(slug);
  const score = (value: number) =>
    hasJury(judging) ? `${value.toLocaleString('uk-UA')} зі 100` : points(value);
  if (results.isPending) return <Skeleton count={3} />;
  if (results.isError)
    return (
      <ErrorState
        compact
        title="Підсумки не завантажились"
        text={results.error.message}
        onRetry={() => void results.refetch()}
      />
    );
  const { items, ballots_count } = results.data;
  const winners = items.filter((row) => row.place !== null && row.place <= 3);
  const rest = items.filter((row) => !winners.includes(row));
  return (
    <section aria-labelledby="results" className="grid min-w-0 gap-4">
      <h2 id="results" className="text-heading">
        Підсумки
      </h2>
      <p className="text-quiet">
        {judging === 'jury'
          ? 'Оцінка журі: середнє за критеріями.'
          : judging === 'mixed'
            ? `Підсумок: ${MIXED_SHARES}. Від читачів найбільше отримує вірш із найбільшою сумою балів. Бюлетенів: ${String(ballots_count)}`
            : `Бюлетенів: ${String(ballots_count)}`}
      </p>
      {winners.length ? (
        <ol className="podium">
          {winners.map((row) => (
            <li key={row.entry.id} data-place={row.place}>
              <strong className="font-display text-3xl text-margin">{row.place} місце</strong>
              <span className="font-display text-xl">{row.entry.title}</span>
              <span className="text-quiet">
                {row.entry.author?.alias}
                <UserBadge appearance={row.entry.author?.appearance} />
              </span>
              <span className="font-medium">{score(row.points)}</span>
            </li>
          ))}
        </ol>
      ) : (
        <Empty title="Переможців немає">
          <p>Жоден вірш не отримав балів.</p>
        </Empty>
      )}
      {rest.length ? (
        <ul aria-label="Інші місця" className="grid divide-y divide-rule border-y border-rule">
          {rest.map((row) => (
            <li key={row.entry.id} className="flex flex-wrap gap-x-4 py-3 wrap-anywhere">
              <span className="w-8 text-quiet">{row.place ?? '—'}</span>
              <span className="min-w-0 flex-1">
                {row.entry.title} · {row.entry.author?.alias}
                <UserBadge appearance={row.entry.author?.appearance} />
              </span>
              <span className="text-quiet">{score(row.points)}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
