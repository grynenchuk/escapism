import { type SyntheticEvent, useState } from 'react';

import { Button } from '@/shared/components/Button';
import { SelectField } from '@/shared/components/Field';
import { Notice } from '@/shared/components/Notice';
import { TextField } from '@/shared/components/TextField';

import {
  headingOf,
  type HighlightKind,
  KIND_LABELS,
  periodOf,
  useHighlightActions,
  useHighlightsOf,
} from './highlights';

const HINTS: Record<HighlightKind, string> = {
  day: 'Один день.',
  week: 'Тиждень, на який припадає дата, з понеділка до неділі.',
  month: 'Увесь місяць, на який припадає дата.',
  custom: 'Від першої дати до останньої, з власним підписом.',
};

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv' }).format();

/** Makes the event the event of a day, a week, a month or any period. For administrators. */
export function HighlightPanel({ slug }: { slug: string }) {
  const list = useHighlightsOf(slug);
  const { add, remove } = useHighlightActions(slug);
  const [kind, setKind] = useState<HighlightKind>('day');
  const [starts, setStarts] = useState(today);
  const [ends, setEnds] = useState('');
  const [label, setLabel] = useState('');
  const [note, setNote] = useState('');
  const custom = kind === 'custom';
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    add.mutate(
      { kind, starts, note, label: custom ? label : '', ends: custom ? ends : null },
      {
        onSuccess: () => {
          setNote('');
          setLabel('');
        },
      },
    );
  };
  const failed = add.error ?? remove.error ?? list.error;
  return (
    <details className="rounded-md bg-raised p-4">
      <summary className="cursor-pointer font-medium">Подія дня, тижня чи іншого періоду</summary>
      <div className="mt-4 grid gap-4">
        <p className="text-sm text-quiet">
          Обрана подія стоїть угорі сторінки «Події» та на головній. На один день, тиждень чи місяць
          буває одна подія: нова замінює попередню.
        </p>
        {list.data?.length ? (
          <ul className="grid gap-2">
            {list.data.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  <strong>{headingOf(item)}</strong>, {periodOf(item)}
                </span>
                <Button
                  look="quiet"
                  busy={remove.isPending && remove.variables === item.id}
                  aria-label={`Прибрати: ${headingOf(item)}, ${periodOf(item)}`}
                  onClick={() => {
                    remove.mutate(item.id);
                  }}
                >
                  Прибрати
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
          <SelectField
            label="Період"
            hint={HINTS[kind]}
            value={kind}
            onChange={(event) => {
              setKind(event.target.value as HighlightKind);
            }}
          >
            {Object.entries(KIND_LABELS).map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </SelectField>
          <TextField
            label={custom ? 'Перший день' : 'Дата'}
            type="date"
            required
            value={starts}
            onChange={(event) => {
              setStarts(event.target.value);
            }}
          />
          {custom ? (
            <>
              <TextField
                label="Останній день"
                type="date"
                required
                min={starts}
                value={ends}
                onChange={(event) => {
                  setEnds(event.target.value);
                }}
              />
              <TextField
                label="Підпис"
                hint="Наприклад: «Подія вихідних»"
                required
                maxLength={60}
                value={label}
                onChange={(event) => {
                  setLabel(event.target.value);
                }}
              />
            </>
          ) : null}
          <TextField
            label="Чому варто прийти (необовʼязково)"
            className="sm:col-span-2"
            maxLength={240}
            value={note}
            onChange={(event) => {
              setNote(event.target.value);
            }}
          />
          <div className="sm:col-span-2">
            <Button type="submit" busy={add.isPending}>
              Призначити
            </Button>
          </div>
        </form>
        {add.isSuccess && !failed ? (
          <Notice title={`Призначено: ${headingOf(add.data)}, ${periodOf(add.data)}`} />
        ) : null}
        {failed ? <Notice tone="error" title={failed.message} /> : null}
      </div>
    </details>
  );
}
