import './honours.css';

import { useState } from 'react';
import { Link } from 'react-router';

import { Button } from '@/shared/components/Button';
import { SelectField, TextArea } from '@/shared/components/Field';
import { Skeleton } from '@/shared/components/Loader';
import { Notice } from '@/shared/components/Notice';
import { TextField } from '@/shared/components/TextField';

import { useConfirmResults, useContestAwards, useDecisions } from './api';
import { day } from './labels';
import type { Decision, Decisions } from './types';

/** The confirmed awards of a finished contest and, for its curator, the form that confirms them. */
export function ContestHonours({ slug, canManage }: { slug: string; canManage: boolean }) {
  return (
    <>
      <OfficialAwards slug={slug} />
      {canManage ? <Confirmation slug={slug} /> : null}
    </>
  );
}

function OfficialAwards({ slug }: { slug: string }) {
  const awards = useContestAwards(slug);
  if (!awards.data?.length) return null;
  return (
    <section aria-labelledby="official" className="grid min-w-0 gap-3">
      <h2 id="official" className="contest-heading">
        Офіційні нагороди
      </h2>
      <ul className="hn-rows">
        {awards.data.map((award) => (
          <li key={award.id} className="hn-row">
            <span>
              <strong>{award.title}</strong> · «{award.entry_title}»
            </span>
            {award.certificate ? (
              <Link to={`/certificates/${award.certificate}`} className="text-margin underline">
                Диплом
              </Link>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Confirmation({ slug }: { slug: string }) {
  const decisions = useDecisions(slug);
  const [open, setOpen] = useState(false);
  if (decisions.isPending) return <Skeleton count={2} />;
  if (decisions.isError)
    return <Notice tone="error" title={decisions.error.message || 'Не вдалося завантажити'} />;
  const confirmed = decisions.data.confirmed_at;
  return (
    <section aria-labelledby="confirm" className="grid min-w-0 gap-3">
      <h2 id="confirm" className="contest-heading">
        Підтвердження результатів
      </h2>
      <p className="text-quiet">
        {confirmed
          ? `Результати підтверджено ${day(confirmed)}, виправлення збережуться в історії.`
          : 'Нагороди й дипломи зʼявляться в авторів лише після твого підтвердження.'}
      </p>
      {open ? (
        <ConfirmForm
          slug={slug}
          data={decisions.data}
          onDone={() => {
            setOpen(false);
          }}
        />
      ) : (
        <Button
          className="justify-self-start"
          look={confirmed ? 'secondary' : 'primary'}
          onClick={() => {
            setOpen(true);
          }}
        >
          {confirmed ? 'Виправити результати' : 'Обрати переможців'}
        </Button>
      )}
      {decisions.data.history.length ? (
        <ul aria-label="Історія підтверджень" className="hn-rows text-quiet">
          {decisions.data.history.map((row) => (
            <li key={row.revision}>
              №{row.revision} · {day(row.created_at)} · {row.actor}
              {row.reason ? ` · ${row.reason}` : ''}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

const KINDS: [Decision['kind'], string][] = [
  ['place', 'Місце'],
  ['finalist', 'Фіналіст'],
  ['jury', 'Відзнака журі'],
  ['audience', 'Симпатії читачів'],
];

type Row = Decision & { key: number };

function ConfirmForm({
  slug,
  data,
  onDone,
}: {
  slug: string;
  data: Decisions;
  onDone: () => void;
}) {
  const confirm = useConfirmResults(slug);
  const [rows, setRows] = useState<Row[]>(() => data.decisions.map((d, key) => ({ ...d, key })));
  const [participants, setParticipants] = useState(data.participants);
  const [reason, setReason] = useState('');
  const correcting = data.confirmed_at !== null;
  const change = (key: number, patch: Partial<Decision>) => {
    setRows(rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  };

  return (
    <form
      className="grid min-w-0 gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        confirm.mutate(
          {
            decisions: rows.map((row) => ({
              entry_id: row.entry_id,
              kind: row.kind,
              place: row.kind === 'place' ? (row.place ?? 1) : null,
              nomination: row.nomination,
              title: row.title,
            })),
            participants,
            reason,
          },
          { onSuccess: onDone },
        );
      }}
    >
      <ul className="hn-rows">
        {rows.map((row, at) => (
          <li key={row.key} className="hn-row">
            <SelectField
              label={`Твір ${String(at + 1)}`}
              value={row.entry_id}
              onChange={(event) => {
                change(row.key, { entry_id: event.target.value });
              }}
            >
              {data.entries.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.title} · {entry.author?.alias}
                </option>
              ))}
            </SelectField>
            <SelectField
              label="Відзнака"
              value={row.kind}
              onChange={(event) => {
                change(row.key, { kind: event.target.value as Decision['kind'] });
              }}
            >
              {KINDS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </SelectField>
            {row.kind === 'place' ? (
              <TextField
                label="Місце"
                type="number"
                min={1}
                max={100}
                required
                value={row.place ?? 1}
                onChange={(event) => {
                  change(row.key, { place: Number(event.target.value) });
                }}
              />
            ) : null}
            <TextField
              label="Номінація"
              maxLength={120}
              value={row.nomination}
              onChange={(event) => {
                change(row.key, { nomination: event.target.value });
              }}
            />
            <Button
              look="quiet"
              aria-label={`Прибрати рядок ${String(at + 1)}`}
              onClick={() => {
                setRows(rows.filter((other) => other.key !== row.key));
              }}
            >
              Прибрати
            </Button>
          </li>
        ))}
      </ul>
      <Button
        look="secondary"
        className="justify-self-start"
        disabled={!data.entries.length}
        onClick={() => {
          const key = Math.max(0, ...rows.map((row) => row.key)) + 1;
          const entry = data.entries[0];
          if (entry)
            setRows([
              ...rows,
              { key, entry_id: entry.id, kind: 'jury', nomination: '', title: '' },
            ]);
        }}
      >
        Додати відзнаку
      </Button>
      <label className="hn-check">
        <input
          type="checkbox"
          checked={participants}
          onChange={(event) => {
            setParticipants(event.target.checked);
          }}
        />
        Видати сертифікати участі всім іншим
      </label>
      {correcting ? (
        <TextArea
          label="Чому виправляєш"
          required
          minLength={3}
          maxLength={500}
          rows={2}
          value={reason}
          onChange={(event) => {
            setReason(event.target.value);
          }}
        />
      ) : null}
      {confirm.error ? <Notice tone="error" title={confirm.error.message} /> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" busy={confirm.isPending} disabled={!rows.length}>
          Підтвердити й опублікувати
        </Button>
        <Button look="quiet" onClick={onDone}>
          Скасувати
        </Button>
      </div>
    </form>
  );
}
