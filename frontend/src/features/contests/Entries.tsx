import './contests.css';

import { type ReactNode, type SyntheticEvent, useId, useRef, useState } from 'react';
import { Link } from 'react-router';

import { ApiError } from '@/shared/api/errors';
import { Button, ButtonLink } from '@/shared/components/Button';
import { ErrorState } from '@/shared/components/ErrorState';
import { Empty } from '@/shared/components/Listing';
import { Skeleton } from '@/shared/components/Loader';
import { Notice } from '@/shared/components/Notice';
import { TextField } from '@/shared/components/TextField';
import { plural } from '@/shared/lib/plural';

import { useEntries, useRemoveEntry, useSaveEntry, useVote } from './api';
import { formatDate } from './labels';
import type { Contest, Entry } from './types';

const PLACES = ['1 місце', '2 місце', '3 місце'];
// Longer poems are folded so that a list of hundreds stays readable.
const FOLD_LINES = 14;
const FOLD_CHARS = 700;
const MAX_BODY = 20_000;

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

  const titleError = local.title ?? fields['title'];
  const bodyError = local.body ?? fields['body'];
  const lines = body.split('\n').filter((line) => line.trim()).length;
  const id = useId();
  const field = useRef<HTMLTextAreaElement>(null);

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
    // The writer's own paper from the shop is the whole sheet: the heading, the poem and the buttons.
    <form
      noValidate
      onSubmit={submit}
      className="poem-sheet writing-paper"
      aria-labelledby={`${id}-heading`}
    >
      <div className="poem-sheet-head">
        <h3 id={`${id}-heading`}>{entry ? 'Змінити вірш' : 'Твій вірш'}</h3>
        <p>
          {entry
            ? 'Зміни побачать одразу після збереження.'
            : `Можна змінити або забрати до ${formatDate(contest.submissions_close_at)}.`}
        </p>
      </div>
      <div className="poem-sheet-field">
        <label htmlFor={`${id}-title`}>Назва вірша</label>
        <input
          id={`${id}-title`}
          className="poem-sheet-title"
          maxLength={180}
          value={title}
          placeholder="Наприклад, «Перший сніг»"
          // eslint-disable-next-line jsx-a11y/no-autofocus
          autoFocus={!entry}
          aria-invalid={titleError ? true : undefined}
          aria-describedby={titleError ? `${id}-title-error` : undefined}
          onChange={(change) => {
            setTitle(change.target.value);
          }}
          onKeyDown={(press) => {
            // Enter goes on to the poem instead of sending an unfinished one.
            if (press.key !== 'Enter' || press.nativeEvent.isComposing) return;
            press.preventDefault();
            field.current?.focus();
          }}
        />
        {titleError ? (
          <p id={`${id}-title-error`} className="poem-sheet-error">
            {titleError}
          </p>
        ) : null}
      </div>
      <div className="poem-sheet-field">
        <label htmlFor={`${id}-body`}>Текст</label>
        <textarea
          id={`${id}-body`}
          ref={field}
          className="poem-sheet-body"
          rows={10}
          maxLength={MAX_BODY}
          value={body}
          placeholder="Кожен рядок — з нового рядка, строфи відділяй порожнім."
          aria-invalid={bodyError ? true : undefined}
          aria-describedby={bodyError ? `${id}-body-error` : undefined}
          onChange={(change) => {
            setBody(change.target.value);
          }}
        />
        {bodyError ? (
          <p id={`${id}-body-error`} className="poem-sheet-error">
            {bodyError}
          </p>
        ) : null}
      </div>
      {save.error ? <Notice tone="error" title={save.error.message} /> : null}
      <div className="poem-sheet-foot">
        <span>
          {lines ? `${String(lines)} ${plural(lines, 'рядок', 'рядки', 'рядків')}` : null}
          {body.length > MAX_BODY - 500 ? ` · ще ${String(MAX_BODY - body.length)} знаків` : null}
        </span>
        <Button look="quiet" onClick={onDone}>
          Скасувати
        </Button>
        <Button type="submit" busy={save.isPending}>
          {entry ? 'Зберегти' : 'Подати вірш'}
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
        <p className="text-center text-quiet">
          Оберіть місця для {needed === 1 ? 'одного вірша' : `${String(needed)} різних віршів`}.
          Бюлетень один і остаточний.
        </p>
      ) : null}
      <ul className="poems">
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
        <h3>{entry.title}</h3>
        <p className="poem-author">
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
          className="min-h-11 justify-self-center font-medium text-margin"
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
