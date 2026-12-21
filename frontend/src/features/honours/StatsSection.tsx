import { number } from './labels';
import type { Honours } from './types';

const monthName = (value: string) =>
  new Date(`${value}-15`).toLocaleDateString('uk-UA', { month: 'short' });

export function StatsSection({ stats }: { stats: Honours['stats'] }) {
  const rows: [string, number][] = [
    ['Творів', stats.works],
    ['Віршів', stats.poems],
    ['Прози', stats.prose],
    ['Слів', stats.words],
    ['Конкурсів', stats.contests],
    ['Перемог', stats.wins],
    ['Нагород', stats.awards],
    ['Досягнень', stats.achievements],
    ['Творчих днів', stats.active_days],
  ];
  const most = Math.max(1, ...stats.activity.map((month) => month.works));
  return (
    <section aria-labelledby="hn-stats">
      <h3 id="hn-stats">Статистика</h3>
      <dl className="hn-numbers">
        {rows.map(([term, value]) => (
          <div key={term}>
            <dt>{term}</dt>
            <dd>{number(value)}</dd>
          </div>
        ))}
      </dl>
      <ol className="hn-months" aria-label="Нові твори за місяцями">
        {stats.activity.map((month) => (
          <li key={month.month}>
            <span
              className="hn-bar"
              style={{ height: `${String((month.works / most) * 100)}%` }}
              aria-hidden="true"
            />
            <span className="hn-date">{monthName(month.month)}</span>
            <span className="sr-only">: {month.works}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
