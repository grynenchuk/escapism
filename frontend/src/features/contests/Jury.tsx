import './jury.css';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';

import { useMe } from '@/features/auth/session';
import { api, unwrap } from '@/shared/api/client';
import { Button } from '@/shared/components/Button';
import { ErrorState } from '@/shared/components/ErrorState';
import { Skeleton } from '@/shared/components/Loader';
import { Notice } from '@/shared/components/Notice';
import { TextField } from '@/shared/components/TextField';

import { useJudges, useJuryChange, useScoreSheet } from './api';
import type { Contest, Judge } from './types';

const STATES: Record<Judge['status'], string> = {
  invited: 'запрошення надіслано',
  accepted: 'у журі',
  declined: 'відмова',
  removed: 'прибрано з журі',
};

/** The invitation a judge has not yet answered. */
export function JudgeInvitation({ contest }: { contest: Contest }) {
  const change = useJuryChange(contest.slug);
  return (
    <div className="jury-invite">
      <p>
        <strong>Тебе запрошують судити цей конкурс.</strong> Суддя не подає в нього власних робіт.
      </p>
      {change.error ? <Notice tone="error" title={change.error.message} /> : null}
      <div className="flex flex-wrap gap-2">
        <Button
          busy={change.isPending}
          onClick={() => {
            change.mutate({ accept: true });
          }}
        >
          Прийняти
        </Button>
        <Button
          look="secondary"
          disabled={change.isPending}
          onClick={() => {
            change.mutate({ accept: false });
          }}
        >
          Відмовитися
        </Button>
      </div>
    </div>
  );
}

/** Who judges. Those who run the contest also invite, remove and see how far each judge is. */
export function JuryPanel({ contest }: { contest: Contest }) {
  const judges = useJudges(contest.slug);
  const change = useJuryChange(contest.slug);
  const open =
    contest.status !== 'cancelled' &&
    !(contest.status === 'published' && contest.phase === 'finished');
  const manages = contest.can_manage;
  if (judges.isPending) return <Skeleton count={2} />;
  if (judges.isError)
    return (
      <ErrorState
        compact
        title="Журі не завантажилось"
        text={judges.error.message}
        onRetry={() => void judges.refetch()}
      />
    );
  return (
    <section aria-labelledby="jury" className="grid min-w-0 gap-3">
      <h2 id="jury" className="contest-heading">
        Журі
      </h2>
      {change.error ? <Notice tone="error" title={change.error.message} /> : null}
      {manages && contest.status === 'draft' ? (
        <p className="text-sm text-quiet">
          Опублікувати можна, коли всі запрошені судді дадуть відповідь і хоча б один погодиться.
        </p>
      ) : null}
      {judges.data.length ? (
        <ul className="jury-list">
          {judges.data.map((row) => (
            <li key={row.judge.slug}>
              <div className="min-w-0">
                <Link to={`/authors/${row.judge.slug}`} className="font-medium">
                  {row.judge.alias}
                </Link>
                <p className="text-sm text-quiet">
                  {manages ? STATES[row.status] : null}
                  {row.assigned === null
                    ? null
                    : ` · оцінено ${String(row.scored)} з ${String(row.assigned)}`}
                  {row.competences.length
                    ? ` · підтверджений суддя: ${row.competences.map((c) => c.category?.label ?? 'усі категорії').join(', ')}`
                    : null}
                </p>
              </div>
              {manages && open && row.status !== 'removed' ? (
                <Button
                  look="quiet"
                  disabled={change.isPending}
                  aria-label={`Прибрати з журі: ${row.judge.alias}`}
                  onClick={() => {
                    change.mutate({ remove: row.judge.slug });
                  }}
                >
                  Прибрати
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-quiet">
          {manages
            ? 'Запроси щонайменше одного суддю, щоб опублікувати конкурс.'
            : 'Склад уточнюється.'}
        </p>
      )}
      {manages && open ? (
        <InviteJudge
          busy={change.isPending}
          onInvite={(slug) => {
            change.mutate({ invite: slug });
          }}
        />
      ) : null}
    </section>
  );
}

function InviteJudge({ busy, onInvite }: { busy: boolean; onInvite: (slug: string) => void }) {
  return (
    <PeopleSearch
      label="Запросити суддю"
      action="Запросити"
      busy={busy}
      onPick={(person) => {
        onInvite(person.slug);
      }}
    />
  );
}

interface Person {
  slug: string;
  alias: string;
}

/** The judges of a contest that is not saved yet: they are invited together with its draft. */
export function JudgePicker({
  chosen,
  error,
  onChange,
}: {
  chosen: Person[];
  error: string | undefined;
  onChange: (next: Person[]) => void;
}) {
  const me = useMe().data?.slug;
  return (
    <div className="grid min-w-0 gap-2">
      <PeopleSearch
        label="Судді"
        action="Обрати"
        error={error}
        hidden={[...chosen.map((person) => person.slug), ...(me ? [me] : [])]}
        onPick={(person) => {
          onChange([...chosen, person]);
        }}
      />
      {chosen.length ? (
        <ul className="jury-list" aria-label="Обрані судді">
          {chosen.map((person) => (
            <li key={person.slug}>
              <span className="min-w-0 wrap-anywhere">{person.alias}</span>
              <Button
                look="quiet"
                aria-label={`Прибрати: ${person.alias}`}
                onClick={() => {
                  onChange(chosen.filter((item) => item.slug !== person.slug));
                }}
              >
                Прибрати
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function PeopleSearch({
  label,
  action,
  busy = false,
  error,
  hidden = [],
  onPick,
}: {
  label: string;
  action: string;
  busy?: boolean;
  error?: string | undefined;
  hidden?: string[];
  onPick: (person: Person) => void;
}) {
  const [q, setQ] = useState('');
  const found = useQuery({
    queryKey: ['people', q],
    queryFn: () => unwrap(api.GET('/api/v1/people', { params: { query: { q } } })),
    enabled: q.trim().length > 1,
  });
  const people = found.data?.filter((person) => !hidden.includes(person.slug));
  return (
    <div className="grid max-w-xl gap-2">
      <TextField
        label={label}
        hint="Почни вводити імʼя або адресу профілю."
        error={error}
        type="search"
        value={q}
        onChange={(event) => {
          setQ(event.target.value);
        }}
        // Inside a form, Enter in a search must not send the form.
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.preventDefault();
        }}
      />
      {people?.length ? (
        <ul className="people-found">
          {people.map((person) => (
            <li key={person.slug}>
              <button
                type="button"
                disabled={busy}
                aria-label={`${action}: ${person.alias}`}
                onClick={() => {
                  onPick({ slug: person.slug, alias: person.alias });
                  setQ('');
                }}
              >
                <span className="min-w-0">
                  {person.alias}
                  {/* The search also looks in profile addresses, so show what matched. */}
                  <small>@{person.slug}</small>
                </span>
                <span aria-hidden="true">{action}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : people ? (
        <p className="text-quiet">Нікого не знайдено.</p>
      ) : null}
    </div>
  );
}

/** The marks after judging: everything for the organiser, their own poems' for an author. */
export function ScoreSheet({ contest }: { contest: Contest }) {
  const sheet = useScoreSheet(contest.slug);
  if (sheet.isPending) return <Skeleton count={2} />;
  if (sheet.isError || !sheet.data.length) return null;
  return (
    <section aria-labelledby="scores" className="grid min-w-0 gap-3">
      <h2 id="scores" className="contest-heading">
        {contest.can_manage ? 'Оцінки суддів' : 'Оцінки твоїх робіт'}
      </h2>
      {sheet.data.map((row) => (
        <details key={row.entry_id} className="jury-sheet">
          <summary>{row.title}</summary>
          {row.scores.length ? (
            <ul>
              {row.scores.map((score) => (
                <li key={score.judge}>
                  <strong>
                    {score.judge}: {score.latest.total}
                  </strong>
                  <span className="text-quiet">
                    {contest.criteria
                      .map(
                        (c, at) =>
                          `${c.name} ${String(score.latest.marks[at] ?? '—')}/${String(c.max)}`,
                      )
                      .join(' · ')}
                  </span>
                  {score.latest.comment ? <p>{score.latest.comment}</p> : null}
                  {score.history.length ? (
                    <span className="text-sm text-quiet">
                      Попередні оцінки:{' '}
                      {score.history.map((old) => old.total ?? 'самовідвід').join(', ')}
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-quiet">Оцінок немає.</p>
          )}
        </details>
      ))}
    </section>
  );
}
