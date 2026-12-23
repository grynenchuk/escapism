import './jury.css';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';

import { useMe } from '@/features/auth/session';
import { UserBadge } from '@/features/economy/Cosmetics';
import { useIsPremium } from '@/features/premium/api';
import { api, unwrap } from '@/shared/api/client';
import { Button } from '@/shared/components/Button';
import { ErrorState } from '@/shared/components/ErrorState';
import { Skeleton } from '@/shared/components/Loader';
import { Notice } from '@/shared/components/Notice';
import { TextField } from '@/shared/components/TextField';
import { searchTerm } from '@/shared/lib/search';

import { useJudges, useJuryChange, useScoreSheet } from './api';
import type { Contest, Judge } from './types';

const STATES: Record<Judge['status'], string> = {
  invited: 'запрошення надіслано',
  accepted: 'у журі',
  declined: 'відмова',
  removed: 'прибрано з журі',
  requested: 'просить взяти в журі',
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
                <UserBadge appearance={row.judge.appearance} />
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
                <div className="flex flex-wrap gap-2">
                  {row.status === 'requested' ? (
                    <Button
                      look="secondary"
                      disabled={change.isPending}
                      aria-label={`Запросити в журі: ${row.judge.alias}`}
                      onClick={() => {
                        change.mutate({ invite: row.judge.slug });
                      }}
                    >
                      Запросити
                    </Button>
                  ) : null}
                  <Button
                    look="quiet"
                    disabled={change.isPending}
                    aria-label={
                      row.status === 'requested'
                        ? `Відхилити заявку: ${row.judge.alias}`
                        : `Прибрати з журі: ${row.judge.alias}`
                    }
                    onClick={() => {
                      change.mutate({ remove: row.judge.slug });
                    }}
                  >
                    {row.status === 'requested' ? 'Відхилити' : 'Прибрати'}
                  </Button>
                </div>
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
          // Those already asked are not offered again; who declined or was removed can be.
          hidden={[
            ...judges.data
              .filter((row) => ['invited', 'accepted', 'requested'].includes(row.status))
              .map((row) => row.judge.slug),
            ...(contest.curator ? [contest.curator.slug] : []),
          ]}
          onType={() => {
            // A new search: the refusal of the last invitation no longer says anything.
            if (change.isError) change.reset();
          }}
          onInvite={(slug) => {
            change.mutate({ invite: slug });
          }}
        />
      ) : null}
      {manages ? null : <OfferToJudge contest={contest} change={change} />}
    </section>
  );
}

/** Premium's part in judging: asking the organiser for a place on the jury. */
function OfferToJudge({
  contest,
  change,
}: {
  contest: Contest;
  change: ReturnType<typeof useJuryChange>;
}) {
  const me = useMe().data;
  const premium = useIsPremium();
  if (contest.judge_status === 'requested')
    return (
      <div className="jury-offer">
        <p role="status">Твою заявку в судді надіслано. Вирішує організатор.</p>
        <Button
          look="quiet"
          busy={change.isPending}
          onClick={() => {
            change.mutate({ accept: false });
          }}
        >
          Забрати заявку
        </Button>
      </div>
    );
  if (contest.can_offer_to_judge)
    return (
      <div className="jury-offer">
        <p>Хочеш судити? Подай заявку: організатор вирішить, чи взяти тебе в журі.</p>
        <Button
          look="secondary"
          busy={change.isPending}
          onClick={() => {
            change.mutate({ offer: true });
          }}
        >
          Подати заявку в судді
        </Button>
      </div>
    );
  const early = contest.phase === 'upcoming' || contest.phase === 'submissions';
  if (!me || premium || contest.status !== 'published' || !early || contest.judge_status)
    return null;
  return (
    <p className="text-sm text-quiet">
      З <Link to="/premium">Преміумом</Link> можна подати заявку в судді цього конкурсу.
    </p>
  );
}

function InviteJudge({
  busy,
  hidden,
  onType,
  onInvite,
}: {
  busy: boolean;
  hidden: string[];
  onType: () => void;
  onInvite: (slug: string) => void;
}) {
  return (
    <PeopleSearch
      label="Запросити суддю"
      action="Запросити"
      busy={busy}
      hidden={hidden}
      onType={onType}
      onPick={(person) => {
        onInvite(person.slug);
      }}
    />
  );
}

interface Person {
  slug: string;
  alias: string;
  appearance?: Record<string, string>;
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
              <span className="min-w-0 wrap-anywhere">
                {person.alias}
                <UserBadge appearance={person.appearance} />
              </span>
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
  onType,
  onPick,
}: {
  label: string;
  action: string;
  busy?: boolean;
  error?: string | undefined;
  hidden?: string[];
  onType?: () => void;
  onPick: (person: Person) => void;
}) {
  const [q, setQ] = useState('');
  const found = useQuery({
    queryKey: ['people', q],
    queryFn: () => unwrap(api.GET('/api/v1/people', { params: { query: { q } } })),
    enabled: searchTerm(q) !== '',
    // Each letter narrows the list shown, instead of emptying it for a moment.
    placeholderData: keepPreviousData,
  });
  const people =
    searchTerm(q) !== ''
      ? found.data?.filter((person) => !hidden.includes(person.slug))
      : undefined;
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
          onType?.();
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
                  onPick({
                    slug: person.slug,
                    alias: person.alias,
                    appearance: person.appearance,
                  });
                  setQ('');
                }}
              >
                <span className="min-w-0">
                  {person.alias}
                  <UserBadge appearance={person.appearance} />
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
