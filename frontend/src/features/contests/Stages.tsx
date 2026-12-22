import './contest-page.css';

import { formatDate } from './labels';
import { hasJury } from './judging';
import type { Contest, ContestPhase } from './types';

const ORDER: ContestPhase[] = ['submissions', 'voting', 'finished'];
const until = (iso: string | null) => (iso ? `до ${formatDate(iso)}` : 'строк не призначено');

/** The way of a contest in three steps, with the current one marked. */
export function Stages({ contest }: { contest: Contest }) {
  const now = ORDER.indexOf(contest.phase);
  const jury = hasJury(contest.judging);
  const winners =
    contest.judging === 'mixed'
      ? 'визначають журі та читачі'
      : jury
        ? 'визначає журі'
        : 'визначають читачі';
  const opens = contest.submissions_open_at ? `з ${formatDate(contest.submissions_open_at)} ` : '';
  const steps = [
    ['Прийом віршів', `${opens}${until(contest.submissions_close_at)}`],
    [
      contest.judging === 'jury'
        ? 'Суддівство'
        : jury
          ? 'Суддівство й голосування'
          : 'Читання й голосування',
      until(contest.voting_close_at),
    ],
    [
      'Підсумки',
      contest.results_announce_at
        ? formatDate(contest.results_announce_at)
        : `переможців ${winners}`,
    ],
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
