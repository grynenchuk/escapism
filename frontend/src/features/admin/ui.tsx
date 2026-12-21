import { ChevronLeft, ChevronRight, Info } from 'lucide-react';
import { type ReactNode, useId, useState } from 'react';

import { Button } from '@/shared/components/Button';
import { ErrorState } from '@/shared/components/ErrorState';
import { SelectField } from '@/shared/components/Field';
import { Skeleton } from '@/shared/components/Loader';
import { TextField } from '@/shared/components/TextField';

import { count } from './format';
import { usePeriod } from './hooks';
import { PERIODS, type PeriodId } from './period';

/** A titled block of the administration. */
export function Panel({
  title,
  hint,
  actions,
  wide = false,
  children,
}: {
  title: string;
  hint?: string;
  actions?: ReactNode;
  /** Takes the whole row of a panel grid. */
  wide?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={wide ? 'adm-panel adm-wide' : 'adm-panel'}>
      <div className="adm-panel-head">
        <h2 id={id}>{title}</h2>
        {actions}
      </div>
      {hint ? <p className="adm-hint">{hint}</p> : null}
      {children}
    </section>
  );
}

/** An explanation that opens on hover, focus or tap. */
export function Hint({ text }: { text: string }) {
  const id = useId();
  return (
    <span className="adm-tip">
      <button type="button" aria-label="Пояснення" aria-describedby={id}>
        <Info aria-hidden="true" size={15} />
      </button>
      <span role="tooltip" id={id}>
        {text}
      </span>
    </span>
  );
}

export function Empty({ text = 'За цими умовами нічого немає.' }: { text?: string }) {
  return <p className="adm-empty">{text}</p>;
}

/** The answer, a placeholder while it comes, or an error with a way to try again. */
export function Data<T>({
  query,
  children,
}: {
  query: {
    data: T | undefined;
    isError: boolean;
    isPlaceholderData?: boolean;
    refetch: () => unknown;
  };
  children: (data: T) => ReactNode;
}) {
  if (query.isError)
    return (
      <ErrorState compact title="Не вдалося завантажити" onRetry={() => void query.refetch()} />
    );
  if (query.data === undefined) return <Skeleton count={3} />;
  return (
    <div className="adm-stack" aria-busy={query.isPlaceholderData || undefined}>
      {children(query.data)}
    </div>
  );
}

export interface Column<T> {
  head: string;
  cell: (row: T) => ReactNode;
  numeric?: boolean;
}

/** A table that scrolls sideways inside itself on narrow screens. */
export function Table<T>({
  label,
  columns,
  rows,
  rowKey,
  empty,
}: {
  label: string;
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  empty?: string;
}) {
  if (!rows.length) return <Empty {...(empty ? { text: empty } : {})} />;
  return (
    // A region that scrolls has to be reachable from the keyboard.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
    <div className="adm-scroll" role="region" aria-label={label} tabIndex={0}>
      <table className="adm-table">
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.head} scope="col" data-numeric={column.numeric || undefined}>
                {column.head}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)}>
              {columns.map((column) => (
                <td key={column.head} data-numeric={column.numeric || undefined}>
                  {column.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Pager({
  total,
  offset,
  limit,
  onMove,
}: {
  total: number;
  offset: number;
  limit: number;
  onMove: (offset: number) => void;
}) {
  if (total === 0) return null;
  return (
    <nav aria-label="Сторінки" className="adm-pager">
      <p>
        {count(Math.min(offset + 1, total))}–{count(Math.min(offset + limit, total))} з{' '}
        {count(total)}
      </p>
      <Button
        look="secondary"
        disabled={offset === 0}
        onClick={() => {
          onMove(Math.max(0, offset - limit));
        }}
      >
        <ChevronLeft aria-hidden="true" size={16} /> Назад
      </Button>
      <Button
        look="secondary"
        disabled={offset + limit >= total}
        onClick={() => {
          onMove(offset + limit);
        }}
      >
        Далі <ChevronRight aria-hidden="true" size={16} />
      </Button>
    </nav>
  );
}

/** A filter with a fixed set of choices; the empty value means "all". */
export function Choice({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly (readonly [string, string])[];
  onChange: (value: string) => void;
}) {
  return (
    <SelectField
      label={label}
      value={value}
      onChange={(event) => {
        onChange(event.target.value);
      }}
    >
      {options.map(([id, name]) => (
        <option key={id} value={id}>
          {name}
        </option>
      ))}
    </SelectField>
  );
}

/** One row of period controls above everything it applies to. */
export function PeriodPicker() {
  const { id, from, to, range, set } = usePeriod();
  return (
    <div className="adm-filters" role="group" aria-label="Період">
      <Choice
        label="Період"
        value={id}
        options={PERIODS}
        onChange={(next) => {
          set(
            (next as PeriodId) === 'custom'
              ? { period: next, from: range.start, to: range.end }
              : { period: next === '30' ? '' : next, from: '', to: '' },
          );
        }}
      />
      {id === 'custom' ? (
        <>
          <TextField
            label="З"
            type="date"
            value={from}
            max={to || undefined}
            onChange={(event) => {
              set({ from: event.target.value });
            }}
          />
          <TextField
            label="По"
            type="date"
            value={to}
            min={from || undefined}
            onChange={(event) => {
              set({ to: event.target.value });
            }}
          />
        </>
      ) : null}
    </div>
  );
}

/** A second press before anything changes, for actions that need no reason. */
export function Confirm({
  label,
  question,
  busy,
  onConfirm,
}: {
  label: string;
  question: string;
  busy: boolean;
  onConfirm: () => void;
}) {
  const [asked, setAsked] = useState(false);
  if (!asked)
    return (
      <Button
        look="secondary"
        onClick={() => {
          setAsked(true);
        }}
      >
        {label}
      </Button>
    );
  return (
    <div className="adm-actions" role="group" aria-label={label}>
      <p>{question}</p>
      <Button
        busy={busy}
        onClick={() => {
          onConfirm();
          setAsked(false);
        }}
      >
        Так, {label.toLowerCase()}
      </Button>
      <Button
        look="quiet"
        onClick={() => {
          setAsked(false);
        }}
      >
        Скасувати
      </Button>
    </div>
  );
}
