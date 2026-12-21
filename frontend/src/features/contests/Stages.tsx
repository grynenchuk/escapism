import './contest-page.css';

import { formatDate } from './labels';
import type { Contest, ContestPhase } from './types';

const ORDER: ContestPhase[] = ['submissions', 'voting', 'finished'];
const until = (iso: string | null) => (iso ? `до ${formatDate(iso)}` : 'строк не призначено');

/** The way of a contest in three steps, with the current one marked. */
export function Stages({ contest }: { contest: Contest }) {
  const now = ORDER.indexOf(contest.phase);
  const opens =
    contest.phase === 'upcoming' && contest.submissions_open_at
      ? `з ${formatDate(contest.submissions_open_at)} `
      : '';
  const steps = [
    ['Прийом віршів', `${opens}${until(contest.submissions_close_at)}`],
    ['Читання й голосування', until(contest.voting_close_at)],
    ['Підсумки', 'переможців визначають читачі'],
  ];
  return (
    <ol className="stages" aria-label="Етапи конкурсу">
      {steps.map(([name, when], at) => (
        <li
          key={name}
          data-state={at < now ? 'done' : at === now ? 'now' : 'next'}
          aria-current={at === now ? 'step' : undefined}
        >
          <strong>{name}</strong>
          <span>{when}</span>
        </li>
      ))}
    </ol>
  );
}
