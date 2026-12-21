import './contests.css';

import { type ReactNode, type SyntheticEvent, useState } from 'react';
import { Link } from 'react-router';

import { ApiError } from '@/shared/api/errors';
import { Button, ButtonLink } from '@/shared/components/Button';
import { ErrorState } from '@/shared/components/ErrorState';
import { TextArea } from '@/shared/components/Field';
import { Empty } from '@/shared/components/Listing';
import { Skeleton } from '@/shared/components/Loader';
import { Notice } from '@/shared/components/Notice';
import { TextField } from '@/shared/components/TextField';

import { useEntries, useRemoveEntry, useSaveEntry, useVote } from './api';
import type { Contest, Entry } from './types';

const PLACES = ['1 місце', '2 місце', '3 місце'];
// Longer poems are folded so that a list of hundreds stays readable.
const FOLD_LINES = 14;
const FOLD_CHARS = 700;

export function EntryForm({
  contest,
  entry,
  onDone,
}: {
  contest: Contest;
  entry?: Entry;
  onDone: () => void;
}) {
  const save = useSaveEntry(contest.slug, entry?.id);
  const [title, setTitle] = useState(entry?.title ?? '');
  const [body, setBody] = useState(entry?.body ?? '');
  const [local, setLocal] = useState<{ title?: string; body?: string }>({});
  const fields = save.error instanceof ApiError ? save.error.fields : {};

  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    const found = {
      ...(title.trim() ? {} : { title: 'Напиши назву.' }),
      ...(body.trim() ? {} : { body: 'Додай текст вірша.' }),
    };
    setLocal(found);
    if (Object.keys(found).length) return;
    save.mutate({ title: title.trim(), body: body.trim() }, { onSuccess: onDone });
  };

  return (
    <form noValidate onSubmit={submit} className="poem">
      <h3 className="text-heading">{entry ? 'Змінити вірш' : 'Ваш вірш'}</h3>
      <TextField
        label="Назва вірша"
        maxLength={180}
        value={title}
        error={local.title ?? fields['title']}
        onChange={(change) => {
          setTitle(change.target.value);
        }}
      />
      <TextArea
        className="writing-paper"
        label="Текст"
        rows={12}
        maxLength={20_000}
        value={body}
        error={local.body ?? fields['body']}
        onChange={(change) => {
          setBody(change.target.value);
        }}
      />
      {save.error ? <Notice tone="error" title={save.error.message} /> : null}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" busy={save.isPending}>
          {entry ? 'Зберегти' : 'Подати вірш'}
        </Button>
        <Button look="quiet" onClick={onDone}>
          Скасувати
        </Button>
      </div>
    </form>
  );
}

/** The poems of a contest, with the ranked ballot while voting is on. */
export function Entries({ contest, signedIn }: { contest: Contest; signedIn: boolean }) {
  const entries = useEntries(contest.slug);
  const vote = useVote(contest.slug);
  const [choice, setChoice] = useState<(string | null)[]>([null, null, null]);
  const [confirming, setConfirming] = useState(false);

  if (entries.isPending) return <Skeleton count={3} />;
  if (entries.isError)
    return (
      <ErrorState
        compact
        title="Вірші не завантажились"
        text={entries.error.message}
        onRetry={() => void entries.refetch()}
      />
    );
  const list = entries.data;
  const invite =
    !signedIn && contest.status === 'published' && contest.phase === 'submissions' ? (
      <ButtonLink to="/sign-in" look="secondary">
        Увійти, щоб додати вірш
      </ButtonLink>
    ) : null;
  if (!list.length)
    return (
      <Empty title="Віршів ще немає">
        <p>{contest.phase === 'finished' ? 'Ніхто не подав творів.' : 'Ваш може бути першим.'}</p>
        {invite}
      </Empty>
    );

  const voting = contest.status === 'published' && contest.phase === 'voting';
  const others = list.filter((item) => !item.mine && item.status === 'active');
  const needed = Math.min(3, others.length);
  const canVote = voting && signedIn && !contest.my_ballot && needed > 0;
  const chosen = choice.slice(0, needed);
  const picked = chosen.filter(Boolean).length;

  // A poem holds one place, and a place holds one poem.
  const place = (id: string, at: number) => {
    setConfirming(false);
    vote.reset();
    setChoice((current) =>
      current.map((held, index) =>
        index === at ? (held === id ? null : id) : held === id ? null : held,
      ),
    );
  };
  const titleOf = (id: string) => list.find((item) => item.id === id)?.title ?? 'твір прибрано';
  const ballot = contest.my_ballot;

  return (
    <div className="grid min-w-0 gap-4">
      {voting && !signedIn ? (
        <Notice title="Щоб голосувати, увійдіть">
          <Link to="/sign-in" className="font-medium text-margin underline">
            Увійти
          </Link>
        </Notice>
      ) : null}
      {voting && ballot ? (
        <Notice tone="success" title="Ваш бюлетень прийнято">
          {[ballot.first, ballot.second, ballot.third]
            .map((id, at) => (id ? `${PLACES[at] ?? ''}: «${titleOf(id)}»` : null))
            .filter(Boolean)
            .join(' · ')}
        </Notice>
      ) : null}
      {canVote ? (
        <p className="text-quiet">
          Оберіть місця для {needed === 1 ? 'одного вірша' : `${String(needed)} різних віршів`}.
          Бюлетень один і остаточний.
        </p>
      ) : null}
      <ul className="grid gap-4">
        {list.map((entry) => (
          <Poem
            key={entry.id}
            contest={contest}
            entry={entry}
            chosen={canVote && chosen.includes(entry.id)}
          >
            {canVote && !entry.mine && entry.status === 'active' ? (
              <div role="group" aria-label={`Місце для «${entry.title}»`} className="places">
                {PLACES.slice(0, needed).map((label, at) => (
                  <button
                    key={label}
                    type="button"
                    aria-pressed={choice[at] === entry.id}
                    onClick={() => {
                      place(entry.id, at);
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            ) : null}
          </Poem>
        ))}
      </ul>
      {canVote ? (
        <div className="ballot-bar">
          <p className="text-sm">
            Обрано {picked} з {needed}
          </p>
          {vote.error ? <Notice tone="error" title={vote.error.message} /> : null}
          {confirming ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">Змінити вже не можна. Подати?</span>
              <Button
                busy={vote.isPending}
                onClick={() => {
                  const [first, second = null, third = null] = chosen;
                  if (first) vote.mutate({ first, second, third });
                }}
              >
                Так, подати
              </Button>
              <Button
                look="quiet"
                onClick={() => {
                  setConfirming(false);
                }}
              >
                Ні
              </Button>
            </div>
          ) : (
            <Button
              disabled={picked < needed}
              onClick={() => {
                setConfirming(true);
              }}
            >
              Проголосувати
            </Button>
          )}
        </div>
      ) : null}
      {invite}
    </div>
  );
}

function Poem({
  contest,
  entry,
  chosen,
  children,
}: {
  contest: Contest;
  entry: Entry;
  chosen: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'edit' | 'withdraw' | 'remove' | null>(null);
  const [reason, setReason] = useState('');
  const remove = useRemoveEntry(contest.slug);
  const long = entry.body.length > FOLD_CHARS || entry.body.split('\n').length > FOLD_LINES;
  const running = contest.status === 'published';
  const active = entry.status === 'active';
  const canChange = entry.mine && active && running && contest.phase === 'submissions';
  const canRemove =
    contest.can_manage && !entry.mine && active && running && contest.phase !== 'finished';
  const close = () => {
    setMode(null);
  };

  if (mode === 'edit')
    return (
      <li>
        <EntryForm contest={contest} entry={entry} onDone={close} />
      </li>
    );

  return (
    <li className="poem" data-chosen={chosen || undefined}>
      <div>
        <h3 className="font-display text-xl font-semibold">{entry.title}</h3>
        <p className="text-sm text-quiet">
          <Link to={`/authors/${entry.author.slug}`} className="hover:text-margin">
            {entry.author.alias}
          </Link>
          {entry.mine ? ' · ваш вірш' : ''}
        </p>
      </div>
      {active ? null : (
        <Notice tone="warning" title="Заявку прибрано">
          {entry.removed_reason}
        </Notice>
      )}
      <p className={`poem-body ${long && !open ? 'line-clamp-[10]' : ''}`}>{entry.body}</p>
      {long ? (
        <button
          type="button"
          aria-expanded={open}
          className="min-h-11 justify-self-start font-medium text-margin"
          onClick={() => {
            setOpen(!open);
          }}
        >
          {open ? 'Згорнути' : 'Читати весь вірш'}
        </button>
      ) : null}
      {children}
      {remove.error ? <Notice tone="error" title={remove.error.message} /> : null}
      {mode === 'withdraw' ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">Забрати вірш із конкурсу?</span>
          <Button
            busy={remove.isPending}
            onClick={() => {
              remove.mutate({ id: entry.id });
            }}
          >
            Так, забрати
          </Button>
          <Button look="quiet" onClick={close}>
            Ні
          </Button>
        </div>
      ) : mode === 'remove' ? (
        <div className="grid gap-2">
          <TextField
            label="Причина"
            maxLength={500}
            value={reason}
            onChange={(change) => {
              setReason(change.target.value);
            }}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={!reason.trim()}
              busy={remove.isPending}
              onClick={() => {
                remove.mutate({ id: entry.id, reason: reason.trim() }, { onSuccess: close });
              }}
            >
              Прибрати
            </Button>
            <Button look="quiet" onClick={close}>
              Скасувати
            </Button>
          </div>
        </div>
      ) : canChange || canRemove ? (
        <div className="flex flex-wrap gap-2">
          {canChange ? (
            <>
              <Button
                look="secondary"
                onClick={() => {
                  setMode('edit');
                }}
              >
                Змінити
              </Button>
              <Button
                look="quiet"
                onClick={() => {
                  setMode('withdraw');
                }}
              >
                Забрати
              </Button>
            </>
          ) : (
            <Button
              look="quiet"
              aria-label={`Прибрати «${entry.title}»`}
              onClick={() => {
                setMode('remove');
              }}
            >
              Прибрати заявку
            </Button>
          )}
        </div>
      ) : null}
    </li>
  );
}
