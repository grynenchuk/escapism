import '@/features/duels/duels.css';
import '@/shared/components/manuscript.css';

import { ArrowLeft, Feather } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link, useParams } from 'react-router';

import { type Duel, useDuel, useMove } from '@/features/duels/api';
import { Versus } from '@/features/duels/DuelParts';
import { deadlineOf, PHASES } from '@/features/duels/labels';
import { ApiError } from '@/shared/api/errors';
import { Button } from '@/shared/components/Button';
import { ErrorState } from '@/shared/components/ErrorState';
import { TextArea } from '@/shared/components/Field';
import { Loader } from '@/shared/components/Loader';
import { Masthead } from '@/shared/components/Masthead';
import { Notice } from '@/shared/components/Notice';
import { Ornamented } from '@/shared/components/Ornament';
import { OrnamentPicker } from '@/shared/components/OrnamentPicker';
import { TextField } from '@/shared/components/TextField';
import { askConfirm } from '@/shared/popups/popups';

export function DuelPage() {
  const { id = '' } = useParams();
  const query = useDuel(id);
  if (query.isPending) return <Loader full label="Відкриваємо дуель…" />;
  if (query.isError) {
    const missing = query.error instanceof ApiError && [404, 422].includes(query.error.status);
    return (
      <ErrorState
        title={missing ? 'Такої дуелі немає' : 'Дуель не відкрилась'}
        {...(missing ? { text: 'Або виклик ще не прийнятий і бачать його лише двоє.' } : {})}
        onRetry={() => void query.refetch()}
        back={{ to: '/duels', label: 'До дуелей' }}
      />
    );
  }
  return <View key={query.data.id} duel={query.data} />;
}

function View({ duel }: { duel: Duel }) {
  const move = useMove(duel.id);
  const people = [duel.challenger, duel.opponent];
  const mine = people[duel.my_role === 'opponent' ? 1 : 0];
  const myText = duel.my_role ? duel.texts.find((t) => t.author_slug === mine?.slug) : undefined;
  const open = duel.phase === 'voting' || duel.phase === 'finished';
  const total = Object.values(duel.votes ?? {}).reduce((sum, count) => sum + count, 0);
  const deadline = deadlineOf(duel);
  return (
    <article className="duels duel-page mx-auto grid w-full min-w-0 gap-8 wrap-anywhere">
      <title>{`${duel.theme} — дуель · Escapism`}</title>
      <Link to="/duels" className="duel-back">
        <ArrowLeft aria-hidden="true" size={16} /> Усі дуелі
      </Link>
      <div className="duel-head">
        <Masthead kicker={`Дуель · ${PHASES[duel.phase]}`} title={duel.theme} />
        <Versus duel={duel} link />
        {deadline ? <p className="duel-deadline">{deadline}</p> : null}
        {duel.message ? (
          <figure className="duel-message">
            <blockquote>«{duel.message}»</blockquote>
            <figcaption>— {duel.challenger.alias}, кидаючи виклик</figcaption>
          </figure>
        ) : null}
      </div>
      {move.error ? <Notice tone="error" title={move.error.message} /> : null}

      {duel.phase === 'pending' ? (
        <div className="duel-note">
          <p>
            {duel.my_role === 'opponent'
              ? 'Рукавичка біля твоїх ніг. Піднімеш?'
              : 'Рукавичку кинуто. Чекаємо, чи її піднімуть.'}
          </p>
          {duel.my_role === 'opponent' ? (
            <div className="flex flex-wrap justify-center gap-3">
              <Button
                busy={move.isPending}
                onClick={() => {
                  move.mutate({ do: 'accept' });
                }}
              >
                Прийняти виклик
              </Button>
              <Button
                look="secondary"
                disabled={move.isPending}
                onClick={() => {
                  move.mutate({ do: 'decline' });
                }}
              >
                Відхилити
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      {duel.phase === 'declined' || duel.phase === 'expired' || duel.phase === 'cancelled' ? (
        <div className="duel-note">
          <p>Цей двобій не відбувся: тема лишилась чекати на інші рядки.</p>
        </div>
      ) : null}

      {duel.phase === 'writing' ? (
        <>
          <ul aria-label="Хто вже подав текст" className="duel-pair">
            {people.map((person) => {
              const done = duel.submitted.includes(person.slug);
              return (
                <li key={person.slug} className="duel-sheet" data-done={done || undefined}>
                  <Feather aria-hidden="true" size={28} />
                  <p>
                    {person.alias}: {done ? 'текст подано' : 'ще пише'}
                  </p>
                </li>
              );
            })}
          </ul>
          {duel.my_role ? (
            <Writing
              key={myText ? 'saved' : 'new'}
              title={myText?.title ?? ''}
              body={myText?.body ?? ''}
              busy={move.isPending}
              saved={move.isSuccess && move.variables.do === 'text'}
              onSave={(title, body) => {
                move.mutate({ do: 'text', title, body });
              }}
            />
          ) : (
            <p className="duel-deadline">Тексти відкриються разом із голосуванням.</p>
          )}
        </>
      ) : null}

      {open ? (
        <div className="duel-pair">
          {people.map((person) => {
            const text = duel.texts.find((entry) => entry.author_slug === person.slug);
            if (!text)
              return (
                <section key={person.slug} className="duel-poem is-blank">
                  <p>{person.alias} не подає тексту: аркуш лишився чистим.</p>
                </section>
              );
            const count = duel.votes?.[person.slug] ?? 0;
            const chosen = duel.my_vote === person.slug;
            return (
              <section key={person.slug} className="duel-poem" data-chosen={chosen || undefined}>
                <h2>{text.title}</h2>
                <p className="duel-byline">
                  <Link to={`/authors/${person.slug}`}>{person.alias}</Link>
                </p>
                <p className="duel-verse">
                  <Ornamented text={text.body} />
                </p>
                {duel.votes ? (
                  <div className="duel-tally">
                    <span aria-hidden="true">
                      <span style={{ width: `${String(total ? (100 * count) / total : 0)}%` }} />
                    </span>
                    <p>голосів: {count}</p>
                  </div>
                ) : null}
                {duel.can_vote ? (
                  <Button
                    look="secondary"
                    className="justify-self-center"
                    disabled={move.isPending}
                    onClick={() => {
                      move.mutate({ do: 'vote', author_slug: person.slug });
                    }}
                  >
                    Голосую за: {person.alias}
                  </Button>
                ) : chosen ? (
                  <p className="duel-mine">❦ Твій голос тут.</p>
                ) : null}
              </section>
            );
          })}
        </div>
      ) : null}

      {duel.phase === 'pending' && duel.my_role === 'challenger' ? (
        <Button
          look="quiet"
          className="justify-self-center"
          disabled={move.isPending}
          onClick={() => {
            move.mutate({ do: 'cancel' });
          }}
        >
          Відкликати виклик
        </Button>
      ) : duel.can_moderate ? (
        <Button
          look="quiet"
          className="justify-self-center"
          disabled={move.isPending}
          onClick={() => {
            void askConfirm({
              title: 'Скасувати дуель?',
              message: 'Повернути її буде не можна.',
              confirmLabel: 'Скасувати дуель',
              cancelLabel: 'Залишити',
              danger: true,
            }).then((yes) => {
              if (yes) move.mutate({ do: 'cancel' });
            });
          }}
        >
          Скасувати як модератор
        </Button>
      ) : null}
    </article>
  );
}

function Writing({
  title,
  body,
  busy,
  saved,
  onSave,
}: {
  title: string;
  body: string;
  busy: boolean;
  saved: boolean;
  onSave: (title: string, body: string) => void;
}) {
  const [draftTitle, setTitle] = useState(title);
  const [draft, setDraft] = useState(body);
  const field = useRef<HTMLTextAreaElement>(null);
  return (
    <form
      aria-label="Мій текст"
      className="duel-writing manuscript grid min-w-0 gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        onSave(draftTitle, draft);
      }}
    >
      <TextField
        label="Назва"
        required
        maxLength={180}
        value={draftTitle}
        onChange={(event) => {
          setTitle(event.target.value);
        }}
      />
      <OrnamentPicker field={field} onChange={setDraft} />
      <TextArea
        label="Текст"
        ref={field}
        required
        rows={12}
        maxLength={10000}
        hint="Суперник побачить його лише під час голосування. Коли подано обидва тексти, змінити їх уже не можна."
        value={draft}
        onChange={(event) => {
          setDraft(event.target.value);
        }}
      />
      {saved ? <Notice tone="success" title="Текст подано" /> : null}
      <Button type="submit" className="justify-self-center" busy={busy}>
        {title ? 'Зберегти зміни' : 'Подати текст'}
      </Button>
    </form>
  );
}
