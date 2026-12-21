import '@/shared/components/cover.css';
import './contests.css';

import { Link } from 'react-router';

import { ButtonLink } from '@/shared/components/Button';

import { entriesLabel, stateOf, timeLeft } from './labels';
import type { Contest } from './types';

export const CONTEST_GRID = 'grid gap-5 grid-cols-[repeat(auto-fill,minmax(min(100%,19rem),1fr))]';

export function ContestCard({ contest }: { contest: Contest }) {
  const path = `/contests/${contest.slug}`;
  const running = contest.status === 'published';
  const left = timeLeft(contest);
  return (
    <li className="min-w-0">
      <article className="tile contest-tile" data-phase={running ? contest.phase : 'off'}>
        <p className="flex flex-wrap items-baseline justify-between gap-2 text-xs font-semibold tracking-wider uppercase">
          <span className="text-margin">{stateOf(contest)}</span>
          {left ? <span className="text-quiet">{left}</span> : null}
        </p>
        <h3 className="font-display text-2xl leading-tight font-semibold">
          <Link to={path} className="hover:text-margin">
            {contest.title}
          </Link>
        </h3>
        <p className="line-clamp-3 font-reading text-quiet">{contest.description}</p>
        <p className="mt-auto border-t border-rule pt-3 text-sm text-quiet">
          {entriesLabel(contest.entries_count)} · {contest.curator.alias}
        </p>
        {running && contest.phase === 'submissions' ? (
          <ButtonLink to={`${path}?add=1`}>Додати вірш</ButtonLink>
        ) : running && contest.phase === 'voting' && !contest.my_ballot ? (
          <ButtonLink to={path}>Голосувати</ButtonLink>
        ) : (
          <ButtonLink to={path} look="secondary">
            {running && contest.phase === 'finished' ? 'Переглянути підсумки' : 'Відкрити'}
          </ButtonLink>
        )}
      </article>
    </li>
  );
}
