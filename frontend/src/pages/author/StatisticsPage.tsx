import './draft.css';
import './tools.css';
import './statistics.css';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ArrowDownRight, ArrowLeft, ArrowUpRight } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';

import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { ErrorState } from '@/shared/components/ErrorState';
import { Loader } from '@/shared/components/Loader';

import { ToolsNav } from './ToolsNav';

type Statistics = components['schemas']['MyStatistics'];
type Key = keyof components['schemas']['MyCounts'];

const NAMES: Record<Key, string> = {
  views: 'Перегляди',
  likes: 'Вподобайки',
  saves: 'Збереження',
  comments: 'Коментарі',
  followers: 'Нові підписники',
};
const KEYS = Object.keys(NAMES) as Key[];
const PERIODS = [
  { days: 7, label: '7 днів' },
  { days: 30, label: '30 днів' },
  { days: 90, label: '3 місяці' },
  { days: 365, label: 'Рік' },
];
const STEP = { day: 'по днях', week: 'по тижнях', month: 'по місяцях' };

const NUMBER = new Intl.NumberFormat('uk-UA');
const DAY = new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const day = (value: string) => DAY.format(new Date(`${value}T00:00:00Z`));

function from(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() - (days - 1));
  return date.toLocaleDateString('sv-SE', { timeZone: 'Europe/Kyiv' });
}

export function StatisticsPage() {
  const [days, setDays] = useState(30);
  const [shown, setShown] = useState<Key>('views');
  const statistics = useQuery({
    queryKey: ['my-statistics', days],
    queryFn: () =>
      unwrap(api.GET('/api/v1/me/statistics', { params: { query: { start: from(days) } } })),
    placeholderData: keepPreviousData,
  });

  return (
    <div className="tool">
      <title>Статистика — Escapism</title>
      <header className="draft-bar">
        <Link to="/author" className="draft-back" aria-label="До майстерні">
          <ArrowLeft aria-hidden="true" size={18} />
          <span>До майстерні</span>
        </Link>
        <h1 className="draft-bar-gap">Статистика</h1>
      </header>
      <ToolsNav />
      <div className="stat-periods" role="group" aria-label="Період">
        {PERIODS.map((period) => (
          <button
            key={period.days}
            type="button"
            aria-pressed={days === period.days}
            onClick={() => {
              setDays(period.days);
            }}
          >
            {period.label}
          </button>
        ))}
      </div>
      {statistics.isPending ? <Loader label="Рахуємо…" /> : null}
      {statistics.isError ? (
        <ErrorState
          compact
          title="Статистика не завантажилась"
          onRetry={() => void statistics.refetch()}
        />
      ) : null}
      {statistics.data ? <Report data={statistics.data} shown={shown} onShow={setShown} /> : null}
    </div>
  );
}

function Report({
  data,
  shown,
  onShow,
}: {
  data: Statistics;
  shown: Key;
  onShow: (key: Key) => void;
}) {
  const top = Math.max(1, ...data.series.map((point) => point[shown]));
  const first = data.series[0];
  const last = data.series.at(-1);
  return (
    <>
      <div className="stat-tiles" role="group" aria-label="Що показати на графіку">
        {KEYS.map((key) => {
          const now = data.totals[key];
          const change = now - (data.previous[key]);
          const Arrow = change < 0 ? ArrowDownRight : ArrowUpRight;
          return (
            <button
              key={key}
              type="button"
              aria-pressed={shown === key}
              onClick={() => {
                onShow(key);
              }}
            >
              <span>{NAMES[key]}</span>
              <strong>{NUMBER.format(now)}</strong>
              {change ? (
                <small data-down={change < 0 || undefined}>
                  <Arrow aria-hidden="true" size={13} />
                  {change > 0 ? '+' : ''}
                  {NUMBER.format(change)} до попереднього
                </small>
              ) : (
                <small>без змін</small>
              )}
            </button>
          );
        })}
      </div>

      <figure className="tool-card stat-chart">
        <figcaption>
          {NAMES[shown]} {STEP[data.bucket]}
        </figcaption>
        <div className="stat-columns" aria-hidden="true">
          {data.series.map((point) => (
            <span key={point.date} title={`${day(point.date)}: ${String(point[shown])}`}>
              <i style={{ height: `${String(((point[shown]) / top) * 100)}%` }} />
            </span>
          ))}
        </div>
        {first && last ? (
          <p className="stat-axis" aria-hidden="true">
            <span>{day(first.date)}</span>
            <span>{day(last.date)}</span>
          </p>
        ) : null}
        <details>
          <summary>Показати таблицею</summary>
          <Table
            head={['Дата', NAMES[shown]]}
            rows={data.series.map((point) => ({
              key: point.date,
              cells: [day(point.date), NUMBER.format(point[shown])],
            }))}
          />
        </details>
      </figure>

      <section className="tool-card" aria-labelledby="stat-works">
        <h2 id="stat-works">Твори за цей період</h2>
        {data.works.length ? (
          <Table
            head={['Твір', 'Перегляди', 'Вподобайки', 'Збереження', 'Коментарі']}
            rows={data.works.map((work) => ({
              key: work.slug,
              cells: [
                <Link key="title" to={`/works/${work.slug}`}>
                  {work.title || 'Без назви'}
                </Link>,
                work.views,
                work.likes,
                work.saves,
                work.comments,
              ],
            }))}
          />
        ) : (
          <p>Опублікованих творів ще немає.</p>
        )}
      </section>
    </>
  );
}

function Table({
  head,
  rows,
}: {
  head: string[];
  rows: { key: string; cells: React.ReactNode[] }[];
}) {
  return (
    <div className="stat-scroll">
      <table>
        <thead>
          <tr>
            {head.map((name) => (
              <th key={name} scope="col">
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              {row.cells.map((cell, at) => (
                <td key={head[at]}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
