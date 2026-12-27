import { type ReactNode, type SyntheticEvent, useState } from 'react';

import { Button } from '@/shared/components/Button';
import { ErrorState } from '@/shared/components/ErrorState';
import { SelectField } from '@/shared/components/Field';
import { Skeleton } from '@/shared/components/Loader';
import { Notice } from '@/shared/components/Notice';
import { TextField } from '@/shared/components/TextField';

import { useMetrics } from './admin';

export function Chips<T extends string>({
  label,
  items,
  value,
  onChange,
}: {
  label: string;
  items: readonly (readonly [T, string])[];
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label={label}>
      {items.map(([id, name]) => (
        <button
          key={id}
          type="button"
          className="hn-more aria-pressed:border-margin aria-pressed:text-margin"
          aria-pressed={value === id}
          onClick={() => {
            onChange(id);
          }}
        >
          {name}
        </button>
      ))}
    </div>
  );
}

export function Loaded<T>({
  query,
  children,
}: {
  query: { data: T | undefined; isError: boolean; refetch: () => unknown };
  children: (data: T) => ReactNode;
}) {
  if (query.data !== undefined) return children(query.data);
  if (query.isError)
    return (
      <ErrorState compact title="Не вдалося завантажити" onRetry={() => void query.refetch()} />
    );
  return <Skeleton variant="block" />;
}

/** A form with its own busy state and the server's answer under it. */
/** A part of the page: what it is for, in a sentence, and then the thing itself. */
export function Block({
  title,
  hint,
  children,
}: {
  title: string;
  hint: string;
  children: ReactNode;
}) {
  return (
    <div className="hn-block">
      <h3>{title}</h3>
      <p className="hn-quiet">{hint}</p>
      {children}
    </div>
  );
}

/** A list with nothing in it yet says what will appear there. */
export function Rows({ empty, children }: { empty: string; children: ReactNode[] }) {
  if (!children.length) return <p className="hn-empty">{empty}</p>;
  return <ul className="hn-rows">{children}</ul>;
}

export function AdminForm({
  title,
  hint,
  submit,
  action,
  onSubmit,
  children,
}: {
  title: string;
  /** What filling this form in does. */
  hint?: string;
  submit: string;
  action: { isPending: boolean; isSuccess: boolean; error: Error | null };
  onSubmit: () => void;
  children: ReactNode;
}) {
  return (
    <form
      aria-label={title}
      className="grid min-w-0 gap-3 rounded-md border border-rule p-4"
      onSubmit={(event: SyntheticEvent) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <h3>{title}</h3>
      {hint ? <p className="hn-quiet">{hint}</p> : null}
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">{children}</div>
      {action.error ? <Notice tone="error" title={action.error.message} /> : null}
      {action.isSuccess ? <Notice tone="success" title="Збережено" /> : null}
      <Button type="submit" className="justify-self-start" busy={action.isPending}>
        {submit}
      </Button>
    </form>
  );
}

/** Taking something back always asks why; the reason goes to the history and the audit. */
export function WithReason({
  label,
  name,
  busy,
  error,
  look = 'quiet',
  className = '',
  onConfirm,
}: {
  label: string;
  /** What is being taken back, so each button has a name of its own. */
  name: string;
  busy: boolean;
  error: Error | null;
  look?: 'secondary' | 'quiet';
  className?: string;
  onConfirm: (reason: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  if (!open)
    return (
      <Button
        look={look}
        className={className}
        aria-label={`${label}: ${name}`}
        onClick={() => {
          setOpen(true);
        }}
      >
        {label}
      </Button>
    );
  return (
    <form
      className="flex w-full min-w-0 flex-wrap items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        onConfirm(reason);
      }}
    >
      <TextField
        label="Причина"
        className="min-w-0 flex-1"
        required
        minLength={3}
        maxLength={500}
        value={reason}
        onChange={(event) => {
          setReason(event.target.value);
        }}
      />
      <Button type="submit" busy={busy}>
        {label}
      </Button>
      <Button
        look="quiet"
        onClick={() => {
          setOpen(false);
        }}
      >
        Скасувати
      </Button>
      {error ? <Notice tone="error" title={error.message} /> : null}
    </form>
  );
}

export interface ConditionRow {
  metric: string;
  threshold: number;
}

export function Conditions({
  value,
  onChange,
}: {
  value: ConditionRow[];
  onChange: (next: ConditionRow[]) => void;
}) {
  const metrics = useMetrics();
  const set = (at: number, patch: Partial<ConditionRow>) => {
    onChange(value.map((row, index) => (index === at ? { ...row, ...patch } : row)));
  };
  return (
    <fieldset className="grid min-w-0 gap-2 sm:col-span-2">
      <legend className="mb-1.5 font-medium">Умови (виконуються всі)</legend>
      {value.map((row, at) => (
        <div key={at} className="flex min-w-0 flex-wrap items-end gap-2">
          <SelectField
            label={`Показник ${String(at + 1)}`}
            className="min-w-0 flex-1"
            value={row.metric}
            onChange={(event) => {
              set(at, { metric: event.target.value });
            }}
          >
            {(metrics.data ?? [{ code: row.metric, label: row.metric }]).map((metric) => (
              <option key={metric.code} value={metric.code}>
                {metric.label}
              </option>
            ))}
          </SelectField>
          <TextField
            label="Поріг"
            type="number"
            min={1}
            required
            value={row.threshold}
            onChange={(event) => {
              set(at, { threshold: Number(event.target.value) });
            }}
          />
          <Button
            look="quiet"
            aria-label={`Прибрати умову ${String(at + 1)}`}
            onClick={() => {
              onChange(value.filter((_, index) => index !== at));
            }}
          >
            Прибрати
          </Button>
        </div>
      ))}
      <Button
        look="secondary"
        className="justify-self-start"
        onClick={() => {
          onChange([...value, { metric: 'works', threshold: 1 }]);
        }}
      >
        Додати умову
      </Button>
    </fieldset>
  );
}
