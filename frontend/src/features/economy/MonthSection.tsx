import { useQuery } from '@tanstack/react-query';

import { api, unwrap } from '@/shared/api/client';
import { ErrorState } from '@/shared/components/ErrorState';
import { Skeleton } from '@/shared/components/Loader';

import { MONTH, plural, sparks } from './api';
import { Amount } from './Spark';

/** The events of the month: five tasks that pay by themselves, and a reward for any four. */
export function MonthSection() {
  const query = useQuery({
    queryKey: MONTH,
    queryFn: () => unwrap(api.GET('/api/v1/me/month')),
  });
  const month = query.data;
  const left = month ? month.days_left : 0;
  return (
    <section className="rw-section rw-month" aria-labelledby="rw-month">
      <div className="rw-row">
        <h2 id="rw-month">{month ? `Події місяця: ${month.title}` : 'Події місяця'}</h2>
        {month ? (
          <span className="eco-quiet">
            {left > 1
              ? `Ще ${String(left)} ${plural(left, 'день', 'дні', 'днів')}`
              : 'Останній день'}
          </span>
        ) : null}
      </div>
      {query.isPending ? <Skeleton variant="block" /> : null}
      {query.isError ? (
        <ErrorState
          compact
          title="Події місяця не завантажились"
          onRetry={() => void query.refetch()}
        />
      ) : null}
      {month ? (
        <>
          <p>{month.lead}</p>
          <ul className="rw-achievements">
            {month.tasks.map((task) => (
              <li key={task.code} data-done={task.paid}>
                <div>
                  <strong>{task.title}</strong>
                  <p className="eco-quiet">{task.hint}</p>
                  {task.paid ? null : (
                    <progress
                      value={task.progress}
                      max={task.goal}
                      aria-label={`${task.title}: ${String(task.progress)} з ${String(task.goal)}`}
                    />
                  )}
                </div>
                <div className="rw-side">
                  <Amount value={task.amount} signed />
                  <span className="eco-quiet">
                    {task.paid
                      ? '✓ Нараховано'
                      : `${task.progress.toLocaleString('uk-UA')} з ${task.goal.toLocaleString('uk-UA')}`}
                  </span>
                </div>
              </li>
            ))}
          </ul>
          <p className="rw-finale" data-done={month.finale_paid}>
            {month.finale_paid
              ? `Місяць пройдено! ${sparks(month.finale)} уже в гаманці.`
              : `Виконай будь-які ${String(month.needed)} з ${String(month.tasks.length)} і отримай ще ${sparks(month.finale)}. Зараз: ${String(month.done)}.`}
          </p>
          <p className="eco-quiet">
            Іскорки нараховуються самі. Свої твори й відгуки собі не рахуються.
          </p>
        </>
      ) : null}
    </section>
  );
}
