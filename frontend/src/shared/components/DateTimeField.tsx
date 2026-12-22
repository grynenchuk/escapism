import './date-time-field.css';

import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'];
const two = (value: number) => String(value).padStart(2, '0');
const dayOf = (date: Date) =>
  `${String(date.getFullYear())}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;

/** `2027-01-05T18:30` as it is read: `05.01.2027, 18:30`. */
const shown = (value: string) => {
  const [date = '', time = ''] = value.split('T');
  return `${date.split('-').reverse().join('.')}, ${time.slice(0, 5)}`;
};

interface Props {
  label: string;
  hint?: string;
  error?: string | undefined;
  /** As a datetime-local field would hold it: `2027-01-05T18:30`, or empty. */
  value: string;
  onChange: (change: { target: { value: string } }) => void;
}

/**
 * A date and time picked in a calendar that waits for «ОК». It is our own control, not a
 * datetime-local input, whose picker has no such button and whose icon not every browser can hide.
 */
export function DateTimeField({ label, hint, error, value, onChange }: Props) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const described = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ');

  const close = () => {
    setOpen(false);
    toggle.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      toggle.current?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  return (
    <div ref={box} className="date-time">
      <label htmlFor={id} className="mb-1.5 block font-medium">
        {label}
      </label>
      <div className="relative">
        <button
          ref={toggle}
          id={id}
          type="button"
          aria-label={`${label}: ${value ? shown(value) : 'не обрано'}`}
          aria-describedby={described || undefined}
          aria-haspopup="dialog"
          aria-expanded={open}
          data-invalid={error ? true : undefined}
          data-empty={value ? undefined : true}
          className="date-time-value"
          onClick={() => {
            setOpen(!open);
          }}
        >
          {value ? shown(value) : 'Обрати дату й час'}
          <CalendarDays aria-hidden="true" className="size-5 shrink-0" />
        </button>
        {open ? (
          <Picker
            label={label}
            value={value}
            onCancel={close}
            onDone={(next) => {
              onChange({ target: { value: next } });
              close();
            }}
          />
        ) : null}
      </div>
      {hint ? (
        <p id={`${id}-hint`} className="mt-1.5 text-sm text-quiet">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="mt-1.5 text-sm text-margin">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** What is chosen here reaches the field only with «ОК». */
function Picker({
  label,
  value,
  onDone,
  onCancel,
}: {
  label: string;
  value: string;
  onDone: (value: string) => void;
  onCancel: () => void;
}) {
  const [date = '', time = ''] = value.split('T');
  const [day, setDay] = useState(date || dayOf(new Date()));
  const [hours = '12', minutes = '00'] = time ? time.split(':') : [];
  const [hour, setHour] = useState(hours);
  const [minute, setMinute] = useState(minutes);
  const [month, setMonth] = useState(() => {
    const [year = 0, number = 1] = day.split('-').map(Number);
    return new Date(year, number - 1, 1);
  });
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // jsdom has no layout, so no scrolling either.
    if (panel.current && 'scrollIntoView' in Element.prototype)
      panel.current.scrollIntoView({ block: 'nearest' });
    panel.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus();
  }, []);

  const year = month.getFullYear();
  const number = month.getMonth();
  // Weeks start on Monday.
  const blank = (month.getDay() + 6) % 7;
  const length = new Date(year, number + 1, 0).getDate();
  const turn = (by: number) => {
    setMonth(new Date(year, number + by, 1));
  };

  return (
    <div ref={panel} role="dialog" aria-label={label} className="date-time-panel">
      <div className="date-time-month">
        <button
          type="button"
          aria-label="Попередній місяць"
          onClick={() => {
            turn(-1);
          }}
        >
          <ChevronLeft aria-hidden="true" className="size-5" />
        </button>
        <strong aria-live="polite">
          {month.toLocaleDateString('uk-UA', { month: 'long', year: 'numeric' })}
        </strong>
        <button
          type="button"
          aria-label="Наступний місяць"
          onClick={() => {
            turn(1);
          }}
        >
          <ChevronRight aria-hidden="true" className="size-5" />
        </button>
      </div>
      <div className="date-time-days">
        {WEEKDAYS.map((name) => (
          <span key={name} aria-hidden="true">
            {name}
          </span>
        ))}
        {Array.from({ length }, (_, at) => {
          const each = new Date(year, number, at + 1);
          const key = dayOf(each);
          return (
            <button
              key={key}
              type="button"
              style={at ? undefined : { gridColumnStart: blank + 1 }}
              aria-label={each.toLocaleDateString('uk-UA', { day: 'numeric', month: 'long' })}
              aria-pressed={key === day}
              onClick={() => {
                setDay(key);
              }}
            >
              {at + 1}
            </button>
          );
        })}
      </div>
      <div className="date-time-clock">
        <span>Час</span>
        <select
          aria-label="Година"
          value={hour}
          onChange={(event) => {
            setHour(event.target.value);
          }}
        >
          {Array.from({ length: 24 }, (_, at) => (
            <option key={at}>{two(at)}</option>
          ))}
        </select>
        :
        <select
          aria-label="Хвилини"
          value={minute}
          onChange={(event) => {
            setMinute(event.target.value);
          }}
        >
          {Array.from({ length: 60 }, (_, at) => (
            <option key={at}>{two(at)}</option>
          ))}
        </select>
      </div>
      <div className="date-time-foot">
        <button
          type="button"
          onClick={() => {
            onDone('');
          }}
        >
          Очистити
        </button>
        <button type="button" onClick={onCancel}>
          Скасувати
        </button>
        <button
          type="button"
          className="date-time-ok"
          onClick={() => {
            onDone(`${day}T${hour}:${minute}`);
          }}
        >
          ОК
        </button>
      </div>
    </div>
  );
}
