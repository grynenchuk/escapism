import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';

import type { components } from '@/shared/api/schema';

import { change, count, day, longDay, percent } from './format';
import { METRIC_HINTS, METRIC_LABELS } from './labels';
import { Empty, Hint, type Tone } from './ui';

type Metric = components['schemas']['Metric'];
type Point = components['schemas']['Point'];
type Bucket = components['schemas']['PeriodOut']['bucket'];

const BUCKET_NOTE: Record<Bucket, string> = {
  day: 'по днях',
  week: 'по тижнях',
  month: 'по місяцях',
};

/** The shape of the period at a glance; the numbers are in the chart and its table. */
export function Sparkline({ points }: { points: Point[] }) {
  const values = points.map((point) => point.value);
  const top = Math.max(1, ...values.map((value) => value ?? 0));
  const step = 100 / Math.max(1, values.length - 1);
  // Days with nothing recorded break the line instead of drawing a false zero.
  const path = values
    .map((value, at) =>
      value === null
        ? ''
        : `${at === 0 || values[at - 1] === null ? 'M' : 'L'}${(at * step).toFixed(2)} ${(
            28 -
            (value / top) * 26
          ).toFixed(2)}`,
    )
    .join('');
  // One or two lone days have no shape to show.
  if (values.filter((value) => value !== null).length < 3) return null;
  return (
    <svg className="adm-spark" viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true">
      <path d={path} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function Delta({ metric }: { metric: Metric }) {
  const delta = change(metric.value, metric.previous);
  if (!delta) return <p className="adm-delta">Немає з чим порівняти</p>;
  const Icon =
    delta.direction === 'up' ? ArrowUpRight : delta.direction === 'down' ? ArrowDownRight : Minus;
  const sign = delta.direction === 'up' ? '+' : '';
  return (
    <p className="adm-delta" data-direction={delta.direction}>
      <Icon aria-hidden="true" size={15} />
      {delta.percent === null ? 'з нуля' : `${sign}${percent(delta.percent)}`}
      <span> · було {count(metric.previous)}</span>
    </p>
  );
}

function tracking(metric: Metric): string | null {
  // Only some numbers depend on recording; the rest are known for all time.
  if (!metric.tracked) return null;
  return metric.tracked_since
    ? `Вимірюється з ${longDay(metric.tracked_since)}`
    : 'Ще не вимірюється: дані з’являться з першими подіями.';
}

/** A headline number with its change, its shape and a way to the details. */
export function StatTile({ metric, to }: { metric: Metric; to?: string }) {
  const note = tracking(metric);
  const label = METRIC_LABELS[metric.key];
  return (
    <article className="adm-tile" aria-label={label}>
      <h3>
        {to ? <Link to={to}>{label}</Link> : label} <Hint text={METRIC_HINTS[metric.key]} />
      </h3>
      <p className="adm-value">{count(metric.value)}</p>
      <Delta metric={metric} />
      <Sparkline points={metric.series} />
      {note ? <p className="adm-note">{note}</p> : null}
    </article>
  );
}

/** A plain number without a period. */
export function Figure({
  label,
  value,
  hint,
  to,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  to?: string;
  tone?: Tone;
}) {
  return (
    <article className="adm-tile" aria-label={label} data-tone={tone}>
      <h3>
        {to ? <Link to={to}>{label}</Link> : label} {hint ? <Hint text={hint} /> : null}
      </h3>
      <p className="adm-value">{value}</p>
    </article>
  );
}

/** One series over time as columns, with a tooltip on each and the same numbers as a table. */
export function Columns({
  label,
  points,
  bucket,
}: {
  label: string;
  points: Point[];
  bucket: Bucket;
}) {
  const [at, setAt] = useState<number | null>(null);
  if (points.every((point) => point.value === null))
    return <Empty text="За цей період ще нічого не вимірювалося." />;
  const top = Math.max(1, ...points.map((point) => point.value ?? 0));
  const name = (point: Point) =>
    bucket === 'week' ? `тиждень з ${day(point.date)}` : day(point.date);
  const shown = at === null ? null : points[at];
  const first = points[0];
  const last = points[points.length - 1];
  return (
    <figure className="adm-chart">
      <figcaption className="adm-note">
        {label}, {BUCKET_NOTE[bucket]}. Найбільше значення: {count(top)}.
      </figcaption>
      {/* Leaving the plot only puts the tooltip away; the columns are the controls. */}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
      <div
        className="adm-plot"
        role="group"
        aria-label={label}
        onMouseLeave={() => {
          setAt(null);
        }}
      >
        {points.map((point, index) => (
          <button
            key={point.date}
            type="button"
            className="adm-column"
            aria-label={`${name(point)}: ${point.value === null ? 'немає даних' : count(point.value)}`}
            onMouseEnter={() => {
              setAt(index);
            }}
            onFocus={() => {
              setAt(index);
            }}
            onBlur={() => {
              setAt(null);
            }}
          >
            {point.value === null ? (
              <span className="adm-unknown" />
            ) : (
              <span
                className="adm-bar"
                style={{ height: `${String((point.value / top) * 100)}%` }}
              />
            )}
          </button>
        ))}
        {shown && at !== null ? (
          <p
            className="adm-float"
            aria-hidden="true"
            style={{ left: `${String(((at + 0.5) / points.length) * 100)}%` }}
            data-side={at < points.length / 2 ? 'start' : 'end'}
          >
            <strong>{shown.value === null ? 'немає даних' : count(shown.value)}</strong>
            <span>{name(shown)}</span>
          </p>
        ) : null}
      </div>
      {first && last ? (
        <p className="adm-axis" aria-hidden="true">
          <span>{day(first.date)}</span>
          <span>{day(last.date)}</span>
        </p>
      ) : null}
      <details className="adm-data">
        <summary>Показати таблицею</summary>
        <div className="adm-scroll">
          <table className="adm-table">
            <thead>
              <tr>
                <th scope="col">Дата</th>
                <th scope="col" data-numeric>
                  {label}
                </th>
              </tr>
            </thead>
            <tbody>
              {points.map((point) => (
                <tr key={point.date}>
                  <td>{longDay(point.date)}</td>
                  <td data-numeric>{count(point.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

/** Magnitudes by category: one hue, each bar named and numbered. */
export function Bars({
  label,
  items,
  empty = 'Даних ще немає.',
}: {
  label: string;
  items: { label: string; value: number; to?: string; note?: string }[];
  empty?: string;
}) {
  if (!items.some((item) => item.value > 0)) return <Empty text={empty} />;
  const top = Math.max(...items.map((item) => item.value));
  return (
    <ul className="adm-bars" aria-label={label}>
      {items.map((item) => (
        <li key={item.label}>
          <span className="adm-bars-name">
            {item.to ? <Link to={item.to}>{item.label}</Link> : item.label}
            {item.note ? <small> · {item.note}</small> : null}
          </span>
          <span className="adm-bars-value">{count(item.value)}</span>
          <span className="adm-bars-track" aria-hidden="true">
            {item.value > 0 ? (
              <span style={{ width: `${String((item.value / top) * 100)}%` }} />
            ) : null}
          </span>
        </li>
      ))}
    </ul>
  );
}
