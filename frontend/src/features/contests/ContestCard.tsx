import '@/shared/components/cover.css';
import './contest-card.css';

import { Link } from 'react-router';

import { entriesLabel, SCOPE_LABELS, stateOf, timeLeft } from './labels';
import type { Contest } from './types';

export const CONTEST_GRID =
  'contest-list grid gap-3 grid-cols-[repeat(auto-fill,minmax(min(100%,19rem),1fr))]';

/** What there is to do in a contest now, and where. */
function actionOf(contest: Contest, path: string): { to: string; label: string; urgent: boolean } {
  if (contest.status === 'published') {
    if (contest.judge_status === 'invited')
      return { to: path, label: 'Відповісти на запрошення', urgent: true };
    if (contest.judge_status === 'accepted' && contest.phase === 'voting')
      return { to: path, label: 'Оцінити роботи', urgent: true };
    if (contest.phase === 'submissions' && !contest.enter_block)
      return { to: `${path}?add=1`, label: 'Додати вірш', urgent: true };
    if (contest.can_vote) return { to: path, label: 'Читати й голосувати', urgent: true };
    if (contest.phase === 'voting') return { to: path, label: 'Читати вірші', urgent: false };
    if (contest.phase === 'finished') return { to: path, label: 'Підсумки', urgent: false };
  }
  return { to: path, label: 'Відкрити', urgent: false };
}

export function ContestCard({ contest }: { contest: Contest }) {
  const path = `/contests/${contest.slug}`;
  const left = timeLeft(contest);
  const action = actionOf(contest, path);
  return (
    <li className="min-w-0">
      <article
        className="tile contest-tile"
        data-phase={contest.status === 'published' ? contest.phase : 'off'}
      >
        <p className="contest-card-status">
          <span className="contest-status-label">{stateOf(contest)}</span>
          <span className="contest-scope" data-scope={contest.scope}>
            {contest.community?.name ?? SCOPE_LABELS[contest.scope]}
          </span>
          {left ? <span className="contest-countdown">{left}</span> : null}
        </p>
        <h3 className="contest-card-title">
          <Link to={path}>{contest.title}</Link>
        </h3>
        <p className="contest-card-description line-clamp-2">
          {contest.description || 'Умови конкурсу ще не додано.'}
        </p>
        <p className="contest-card-meta">
          <span>
            {entriesLabel(contest.entries_count)}
            {contest.curator ? (
              <>
                {' · '}
                <Link to={`/authors/${contest.curator.slug}`}>{contest.curator.alias}</Link>
              </>
            ) : null}
          </span>
          <Link
            to={action.to}
            className="contest-card-action"
            data-urgent={action.urgent || undefined}
            aria-label={`${action.label}: ${contest.title}`}
          >
            {action.label} <span aria-hidden="true">→</span>
          </Link>
        </p>
      </article>
    </li>
  );
}
