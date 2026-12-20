import './contests.css';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, Heart, Plus, Scale, Trophy, Users } from 'lucide-react';
import { type SubmitEvent, useState } from 'react';
import { Link } from 'react-router';

import { useMe } from '@/features/auth/session';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { ErrorState } from '@/shared/components/ErrorState';
import { Loader } from '@/shared/components/Loader';
import { Masthead } from '@/shared/components/Masthead';

type Contest = components['schemas']['ContestOut'];
type Body = components['schemas']['ContestCreate'];

const TABS = [
  { key: 'active', label: 'Активні' },
  { key: 'completed', label: 'Результати' },
  { key: 'mine', label: 'Моя участь' },
] as const;
const EMPTY = {
  active: 'Зараз немає відкритих конкурсів.',
  completed: 'Підсумків ще немає.',
  mine: 'Ти ще не подавав(-ла) робіт на конкурси.',
};
const STAGE = {
  accepting: 'Приймаємо роботи',
  judging: 'Триває оцінювання',
  completed: 'Підсумки',
};
const PLACES = ['Перше місце', 'Друге місце', 'Третє місце'];
const DATE = new Intl.DateTimeFormat('uk-UA', {
  day: 'numeric',
  month: 'long',
  hour: '2-digit',
  minute: '2-digit',
});

function useContestAction<T>(action: (input: T) => Promise<unknown>, done?: () => void) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: action,
    onSuccess: async () => {
      done?.();
      await client.invalidateQueries({ queryKey: ['contests'] });
    },
  });
}

export function ContestsPage() {
  const me = useMe().data;
  const [tab, setTab] = useState<(typeof TABS)[number]['key']>('active');
  const [creating, setCreating] = useState(false);
  const contests = useQuery({
    queryKey: ['contests'],
    queryFn: () => unwrap(api.GET('/api/v1/contests')),
  });
  const canCreate = Boolean(me?.permissions.includes('work.feature'));
  const shown = (contests.data ?? []).filter((contest) =>
    tab === 'mine'
      ? contest.entries.some((entry) => entry.mine)
      : (contest.stage === 'completed') === (tab === 'completed'),
  );

  return (
    <div className="contests">
      <title>Конкурси · Escapism</title>
      <Masthead
        title="Конкурси"
        lead="Подай свій твір на тему, дочекайся підсумків і переглянь переможців."
        actions={
          canCreate ? (
            <button
              type="button"
              className="contest-button is-main"
              onClick={() => {
                setCreating(!creating);
              }}
            >
              <Plus aria-hidden="true" size={16} /> Новий конкурс
            </button>
          ) : null
        }
      />
      {creating ? (
        <NewContest
          canReward={Boolean(me?.permissions.includes('economy.manage'))}
          onDone={() => {
            setCreating(false);
          }}
        />
      ) : null}
      <div className="segmented" role="group" aria-label="Які конкурси показати">
        {TABS.filter(({ key }) => key !== 'mine' || me).map(({ key, label }) => (
          <button
            key={key}
            type="button"
            aria-pressed={tab === key}
            className={tab === key ? 'is-on' : ''}
            onClick={() => {
              setTab(key);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {contests.isPending ? <Loader label="Завантажуємо конкурси…" /> : null}
      {contests.isError ? (
        <ErrorState
          title="Не вдалося завантажити конкурси"
          text="Перевір з’єднання й спробуй ще раз."
          onRetry={() => void contests.refetch()}
        />
      ) : null}
      {contests.data && shown.length === 0 ? <p className="contest-quiet">{EMPTY[tab]}</p> : null}
      {shown.map((contest) => (
        <ContestCard key={contest.id} contest={contest} />
      ))}
    </div>
  );
}

function ContestCard({ contest }: { contest: Contest }) {
  const me = useMe().data;
  const mine = contest.entries.find((entry) => entry.mine);
  const completed = contest.stage === 'completed';
  const judging = contest.stage === 'judging';
  // Readers are those with no other say: not a judge and not a participant.
  const reader = Boolean(me) && !contest.is_judge && !mine;
  const favourite = Math.max(0, ...contest.entries.map((entry) => entry.votes ?? 0));
  const params = { path: { contest_id: contest.id } };
  const mark = useContestAction(({ entry, score }: { entry: string; score: number }) =>
    unwrap(
      api.PUT('/api/v1/contests/{contest_id}/entries/{entry_id}/score', {
        params: { path: { contest_id: contest.id, entry_id: entry } },
        body: { score },
      }),
    ),
  );
  const vote = useContestAction((entry_id: string) =>
    unwrap(api.PUT('/api/v1/contests/{contest_id}/vote', { params, body: { entry_id } })),
  );
  const error = mark.error ?? vote.error;
  return (
    <article className="contest">
      <header>
        <p className={`contest-stage is-${contest.stage}`}>{STAGE[contest.stage]}</p>
        <h2>{contest.title}</h2>
        {contest.topic ? <p className="contest-topic">Тема: {contest.topic}</p> : null}
      </header>
      <p className="contest-conditions">{contest.conditions}</p>
      <ul className="contest-facts">
        <li>
          <CalendarClock aria-hidden="true" size={15} /> Роботи до{' '}
          {DATE.format(new Date(contest.closes_at))}
        </li>
        <li>
          <Users aria-hidden="true" size={15} /> Учасників: {contest.entries.length}
        </li>
        {contest.prize ? (
          <li>
            <Trophy aria-hidden="true" size={15} /> Приз: {contest.prize} Іскорок
          </li>
        ) : null}
      </ul>

      <Judges contest={contest} />
      {judging && contest.is_judge ? (
        <p className="contest-role">Ти суддя цього конкурсу: постав кожній роботі оцінку.</p>
      ) : null}
      {judging && reader ? (
        <p className="contest-role">Проголосуй за роботу, яка сподобалась найбільше.</p>
      ) : null}

      {contest.entries.length ? (
        <ol className="contest-entries">
          {contest.entries.map((entry) => (
            <li key={entry.id} className={entry.place ? `is-place-${String(entry.place)}` : ''}>
              {completed ? <span className="contest-place">{entry.place ?? '·'}</span> : null}
              <span>
                <Link to={`/works/${entry.work.slug}`}>{entry.work.title}</Link>
                <small>
                  <Link to={`/authors/${entry.author.slug}`}>{entry.author.alias}</Link>
                  {entry.mine ? ' · твоя робота' : ''}
                </small>
                {entry.score !== null || entry.votes !== null ? (
                  <small>
                    {entry.score !== null ? `Судді: ${String(entry.score)} з 10` : 'Без оцінок'}
                    {` · Голосів читачів: ${String(entry.votes ?? 0)}`}
                    {completed && favourite > 0 && entry.votes === favourite
                      ? ' · вибір читачів'
                      : ''}
                  </small>
                ) : null}
              </span>
              {judging && contest.is_judge ? (
                <select
                  className="contest-mark"
                  aria-label={`Оцінка для «${entry.work.title}»`}
                  value={entry.my_score ?? ''}
                  disabled={mark.isPending}
                  onChange={(event) => {
                    mark.mutate({ entry: entry.id, score: Number(event.target.value) });
                  }}
                >
                  <option value="" disabled>
                    Оцінка
                  </option>
                  {Array.from({ length: 10 }, (_, at) => (
                    <option key={at} value={at + 1}>
                      {at + 1}
                    </option>
                  ))}
                </select>
              ) : null}
              {judging && reader ? (
                <button
                  type="button"
                  className="contest-button contest-mark"
                  aria-pressed={entry.my_vote}
                  disabled={vote.isPending}
                  onClick={() => {
                    vote.mutate(entry.id);
                  }}
                >
                  <Heart
                    aria-hidden="true"
                    size={16}
                    fill={entry.my_vote ? 'currentColor' : 'none'}
                  />
                  {entry.my_vote ? 'Мій голос' : 'Голосувати'}
                </button>
              ) : null}
            </li>
          ))}
        </ol>
      ) : null}
      {error ? (
        <p className="contest-error" role="alert">
          {error.message}
        </p>
      ) : null}

      {contest.stage === 'accepting' ? (
        me ? (
          <Participate contest={contest} entered={Boolean(mine)} slug={me.slug} />
        ) : (
          <Link to="/sign-in?next=/contests" className="contest-button is-main">
            Увійти, щоб узяти участь
          </Link>
        )
      ) : null}
      {contest.stage === 'judging' && contest.can_manage && contest.entries.length ? (
        <Results contest={contest} />
      ) : null}
    </article>
  );
}

/** Who judges, and for the organisers the means to change it. */
function Judges({ contest }: { contest: Contest }) {
  const [slug, setSlug] = useState('');
  const add = useContestAction(
    (name: string) =>
      unwrap(
        api.PUT('/api/v1/contests/{contest_id}/judges/{slug}', {
          params: { path: { contest_id: contest.id, slug: name } },
        }),
      ),
    () => {
      setSlug('');
    },
  );
  const remove = useContestAction((name: string) =>
    unwrap(
      api.DELETE('/api/v1/contests/{contest_id}/judges/{slug}', {
        params: { path: { contest_id: contest.id, slug: name } },
      }),
    ),
  );
  const manages = contest.can_manage && contest.stage !== 'completed';
  const error = add.error ?? remove.error;
  if (!manages && !contest.judges.length) return null;
  return (
    <div className="contest-judges">
      <p>
        <Scale aria-hidden="true" size={15} /> Судді:{' '}
        {contest.judges.length ? null : 'ще не призначені'}
        {contest.judges.map((judge) => (
          <span key={judge.slug}>
            <Link to={`/authors/${judge.slug}`}>{judge.alias}</Link>
            {manages ? (
              <button
                type="button"
                aria-label={`Зняти суддю ${judge.alias}`}
                onClick={() => {
                  remove.mutate(judge.slug);
                }}
              >
                ×
              </button>
            ) : null}
          </span>
        ))}
      </p>
      {manages ? (
        <form
          className="contest-actions"
          onSubmit={(event) => {
            event.preventDefault();
            // The address of a profile, with or without the @ or the whole link.
            const name = slug.trim().split('/').pop()?.replace(/^@/, '') ?? '';
            if (name) add.mutate(name);
          }}
        >
          <input
            aria-label="Адреса профілю судді"
            placeholder="@адреса профілю"
            value={slug}
            onChange={(event) => {
              setSlug(event.target.value);
            }}
          />
          <button type="submit" className="contest-button" disabled={add.isPending}>
            Додати суддю
          </button>
        </form>
      ) : null}
      {error ? (
        <p className="contest-error" role="alert">
          {error.message}
        </p>
      ) : null}
    </div>
  );
}

/** Choosing one of one's own published works, or taking it back. */
function Participate({
  contest,
  entered,
  slug,
}: {
  contest: Contest;
  entered: boolean;
  slug: string;
}) {
  const [work, setWork] = useState('');
  const [open, setOpen] = useState(false);
  const works = useQuery({
    queryKey: ['contests', 'my-works', slug],
    queryFn: () => unwrap(api.GET('/api/v1/authors/{slug}', { params: { path: { slug } } })),
    enabled: open,
    retry: false,
  });
  const params = { path: { contest_id: contest.id } };
  const enter = useContestAction(
    (work_slug: string) =>
      unwrap(api.PUT('/api/v1/contests/{contest_id}/entry', { params, body: { work_slug } })),
    () => {
      setOpen(false);
      setWork('');
    },
  );
  const leave = useContestAction(() =>
    unwrap(api.DELETE('/api/v1/contests/{contest_id}/entry', { params })),
  );
  const error = enter.error ?? leave.error;
  const items = works.data?.works.items ?? [];

  return (
    <div className="contest-actions">
      {open ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (work) enter.mutate(work);
          }}
        >
          <select
            aria-label="Твір на конкурс"
            value={work}
            required
            onChange={(event) => {
              setWork(event.target.value);
            }}
          >
            <option value="">Обери свій опублікований твір</option>
            {items.map((item) => (
              <option key={item.id} value={item.slug}>
                {item.title}
              </option>
            ))}
          </select>
          <button type="submit" className="contest-button is-main" disabled={enter.isPending}>
            Подати
          </button>
          <button
            type="button"
            className="contest-button"
            onClick={() => {
              setOpen(false);
            }}
          >
            Скасувати
          </button>
          {works.isError ? (
            <p className="contest-quiet">
              Щоб узяти участь, відкрий свій профіль і опублікуй твір.
            </p>
          ) : null}
          {works.data && items.length === 0 ? (
            <p className="contest-quiet">
              Спершу <Link to="/author">опублікуй твір</Link>.
            </p>
          ) : null}
        </form>
      ) : (
        <>
          <button
            type="button"
            className="contest-button is-main"
            onClick={() => {
              setOpen(true);
            }}
          >
            {entered ? 'Замінити твір' : 'Узяти участь'}
          </button>
          {entered ? (
            <button
              type="button"
              className="contest-button"
              disabled={leave.isPending}
              onClick={() => {
                leave.mutate(undefined);
              }}
            >
              Відкликати
            </button>
          ) : null}
        </>
      )}
      {error ? (
        <p className="contest-error" role="alert">
          {error.message}
        </p>
      ) : null}
    </div>
  );
}

/** The organisers name up to three places. It cannot be undone, so it asks first. */
function Results({ contest }: { contest: Contest }) {
  const [places, setPlaces] = useState(['', '', '']);
  const finish = useContestAction((ids: string[]) =>
    unwrap(
      api.POST('/api/v1/contests/{contest_id}/results', {
        params: { path: { contest_id: contest.id } },
        body: { places: ids },
      }),
    ),
  );
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    const ids = places.filter(Boolean);
    if (ids.length && window.confirm('Оприлюднити підсумки? Змінити їх потім не можна.'))
      finish.mutate(ids);
  };
  return (
    <form className="contest-results" onSubmit={submit}>
      <h3>Підбити підсумки</h3>
      {PLACES.slice(0, contest.entries.length).map((label, at) => (
        <label key={label}>
          {label}
          <select
            value={places[at]}
            required={at === 0}
            onChange={(event) => {
              setPlaces(places.map((value, i) => (i === at ? event.target.value : value)));
            }}
          >
            <option value="">—</option>
            {contest.entries.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.work.title} · {entry.author.alias}
              </option>
            ))}
          </select>
        </label>
      ))}
      <button type="submit" className="contest-button is-main" disabled={finish.isPending}>
        Оприлюднити
      </button>
      {finish.error ? (
        <p className="contest-error" role="alert">
          {finish.error.message}
        </p>
      ) : null}
    </form>
  );
}

function NewContest({ canReward, onDone }: { canReward: boolean; onDone: () => void }) {
  const create = useContestAction(
    (body: Body) => unwrap(api.POST('/api/v1/contests', { body })),
    onDone,
  );
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const text = (name: string) => {
      const value = data.get(name);
      return typeof value === 'string' ? value : '';
    };
    create.mutate({
      title: text('title'),
      topic: text('topic'),
      conditions: text('conditions'),
      prize: Number(text('prize') || 0),
      closes_at: new Date(text('closes_at')).toISOString(),
    });
  };
  return (
    <form className="contest contest-new" onSubmit={submit}>
      <label>
        Назва
        <input name="title" required minLength={2} maxLength={120} />
      </label>
      <label>
        Тема
        <input name="topic" maxLength={250} />
      </label>
      <label>
        Умови
        <textarea name="conditions" required maxLength={6000} rows={4} />
      </label>
      <label>
        Приймаємо роботи до
        <input name="closes_at" type="datetime-local" required />
      </label>
      {canReward ? (
        <label>
          Приз за перше місце, Іскорок
          <input name="prize" type="number" min={0} max={100000} defaultValue={0} />
        </label>
      ) : null}
      <button type="submit" className="contest-button is-main" disabled={create.isPending}>
        Оголосити
      </button>
      {create.error ? (
        <p className="contest-error" role="alert">
          {create.error.message}
        </p>
      ) : null}
    </form>
  );
}
