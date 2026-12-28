import { useState } from 'react';
import { Link } from 'react-router';

import { UserBadge } from '@/features/economy/Cosmetics';
import { Avatar } from '@/features/shell/AppShell';
import type { components } from '@/shared/api/schema';
import { ErrorState } from '@/shared/components/ErrorState';
import { Skeleton } from '@/shared/components/Loader';
import { plural } from '@/shared/lib/plural';

import { type Period, useRanking } from './api';

type Row = components['schemas']['RankingRow'];

const PERIODS: [Period, string][] = [
  ['month', 'Місяць'],
  ['year', 'Рік'],
  ['all', 'Увесь час'],
];
const POINTS = new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 1 });

/** Who wins most, in duels and in the themes of the week alike. */
export function Ranking() {
  const [period, setPeriod] = useState<Period>('month');
  const { data, isPending, isError, refetch } = useRanking(period);
  const mine = data?.mine;
  const listed = data?.items.some((row) => row.author.slug === mine?.author.slug);
  return (
    <section aria-label="Рейтинг дуелей" className="duel-ranking">
      <div className="segmented" role="group" aria-label="За який час">
        {PERIODS.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={period === id}
            onClick={() => {
              setPeriod(id);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {isPending ? (
        <Skeleton count={3} />
      ) : isError ? (
        <ErrorState compact title="Рейтинг не завантажився" onRetry={() => void refetch()} />
      ) : data.items.length ? (
        <ol className="duel-places">
          {data.items.map((row) => (
            <Line key={row.author.slug} row={row} mine={row.author.slug === mine?.author.slug} />
          ))}
          {mine && !listed ? <Line row={mine} mine /> : null}
        </ol>
      ) : (
        <div className="duel-empty">
          <span aria-hidden="true">❦</span>
          <p>Перше місце ще вільне</p>
          <p>За цей час ніхто не переміг. Кинь виклик або напиши на тему тижня.</p>
        </div>
      )}
      <p className="duel-deadline">
        Перемога дає 1 бал, нічия 0,5. У командній дуелі бал отримує кожен у команді. Рахуються і
        теми тижня.
      </p>
    </section>
  );
}

function Line({ row, mine }: { row: Row; mine: boolean }) {
  const { author, wins, draws } = row;
  const facts = [
    wins ? `${String(wins)} ${plural(wins, 'перемога', 'перемоги', 'перемог')}` : '',
    draws ? `${String(draws)} ${plural(draws, 'нічия', 'нічиї', 'нічиїх')}` : '',
  ].filter(Boolean);
  return (
    <li data-mine={mine || undefined} data-place={row.place}>
      <span className="duel-place">
        <span className="sr-only">Місце </span>
        {row.place}
      </span>
      <Avatar name={author.alias} appearance={author.appearance} />
      <span className="duel-who">
        <Link to={`/authors/${author.slug}`}>
          {author.alias}
          <UserBadge appearance={author.appearance} />
        </Link>
        <small>
          {mine ? 'Це ти · ' : ''}
          {facts.join(' · ')}
        </small>
      </span>
      <strong className="duel-points">
        {POINTS.format(row.score)} <small>бал.</small>
      </strong>
    </li>
  );
}
