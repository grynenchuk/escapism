import '@/features/duels/duels.css';

import { ArrowLeft, Feather } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link, useParams } from 'react-router';

import { type Duel, useDuel, useMove } from '@/features/duels/api';
import { Score, sideOf, Versus } from '@/features/duels/DuelParts';
import { deadlineOf, PHASES } from '@/features/duels/labels';
import { PersonField, slugOf, TeamFields } from '@/features/duels/PersonField';
import { Voters } from '@/features/duels/Voters';
import { Writing } from '@/features/duels/Writing';
import { useMe } from '@/features/auth/session';
import { ApiError } from '@/shared/api/errors';
import { Button } from '@/shared/components/Button';
import { ErrorState } from '@/shared/components/ErrorState';
import { Loader } from '@/shared/components/Loader';
import { Masthead } from '@/shared/components/Masthead';
import { Notice } from '@/shared/components/Notice';
import { Ornamented } from '@/shared/components/Ornament';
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
        {...(missing ? { text: 'Або виклик ще не прийнятий і бачать його лише учасники.' } : {})}
        onRetry={() => void query.refetch()}
        back={{ to: '/duels', label: 'До дуелей' }}
      />
    );
  }
  return <View key={query.data.id} duel={query.data} />;
}

// Past this a text is folded, so that both can be compared and voted on without a long way down.
const LONG_CHARS = 700;
const LONG_LINES = 16;
const isLong = (body: string) => body.length > LONG_CHARS || body.split('\n').length > LONG_LINES;

function View({ duel }: { duel: Duel }) {
  const move = useMove(duel.id);
  const me = useMe().data;
  const teams = duel.team_size > 1;
  const sides = [
    { captain: duel.challenger, team: sideOf(duel, 'challenger') },
    { captain: duel.opponent, team: sideOf(duel, 'opponent') },
  ];
  // While people write, the only text the server shows is one's own.
  const myText = duel.my_role && duel.phase === 'writing' ? duel.texts[0] : undefined;
  const ownText = duel.texts.find((entry) => entry.author_slug === me?.slug);
  const [editing, setEditing] = useState(false);
  const open = duel.phase === 'voting' || duel.phase === 'finished';
  const deadline = deadlineOf(duel);
  // On a narrow screen one side is read at a time.
  const [reading, setReading] = useState(duel.challenger.slug);
  const pair = useRef<HTMLDivElement>(null);
  const read = (slug: string) => {
    setReading(slug);
    // From the end of one text to the beginning of the other.
    if (pair.current && pair.current.getBoundingClientRect().top < 0)
      pair.current.scrollIntoView({ block: 'start' });
  };
  // Whose long texts are open in full.
  const [unfolded, setUnfolded] = useState<string[]>([]);
  return (
    <article className="duels duel-page mx-auto grid w-full min-w-0 gap-8 wrap-anywhere">
      <title>{`${duel.theme} — дуель · Escapism`}</title>
      <Link to="/duels" className="duel-back">
        <ArrowLeft aria-hidden="true" size={16} /> Усі дуелі
      </Link>
      <div className="duel-head">
        <Masthead
          kicker={`${teams ? `Дуель ${String(duel.team_size)} на ${String(duel.team_size)}` : 'Дуель'} · ${PHASES[duel.phase]}${duel.stake ? ` · ставка ${String(duel.stake)} ✦` : ''}`}
          title={duel.theme}
        />
        <Versus duel={duel} link />
        <Score duel={duel} />
        {deadline ? <p className="duel-deadline">{deadline}</p> : null}
        {duel.message ? (
          <figure className="duel-message">
            <blockquote>«{duel.message}»</blockquote>
            <figcaption>— {duel.challenger.alias}, кидаючи виклик</figcaption>
          </figure>
        ) : null}
      </div>
      {move.error ? <Notice tone="error" title={move.error.message} /> : null}

      {duel.phase === 'pending' ? <Pending duel={duel} move={move} mine={me?.slug} /> : null}

      {duel.phase === 'declined' || duel.phase === 'expired' || duel.phase === 'cancelled' ? (
        <div className="duel-note">
          <p>Цей двобій не відбувся: тема лишилась чекати на інші рядки.</p>
        </div>
      ) : null}

      {duel.phase === 'writing' ? (
        <>
          <ul aria-label="Хто вже подав текст" className="duel-pair">
            {sides
              .flatMap(({ team }) => team)
              .map(({ author: person }) => {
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
              hint={
                teams
                  ? 'Інші, навіть твоя команда, побачать його лише під час голосування. Змінити текст можна, поки ніхто не проголосував.'
                  : 'Суперник побачить його лише під час голосування. Змінити текст можна, поки ніхто не проголосував.'
              }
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
        <>
          {duel.can_edit && ownText ? (
            editing ? (
              <Writing
                title={ownText.title}
                body={ownText.body}
                busy={move.isPending}
                saved={false}
                hint="Зберегти зміни можна, поки ніхто не проголосував."
                onSave={(title, body) => {
                  move.mutate(
                    { do: 'text', title, body },
                    {
                      onSuccess: () => {
                        setEditing(false);
                      },
                    },
                  );
                }}
              />
            ) : (
              <div className="grid justify-items-center gap-2">
                <Button
                  look="secondary"
                  onClick={() => {
                    setEditing(true);
                  }}
                >
                  Змінити свій текст
                </Button>
                <p className="duel-deadline">Можна, поки ніхто не проголосував.</p>
              </div>
            )
          ) : null}
          <div className="duel-switch" role="group" aria-label="Чий текст читати">
            {sides.map(({ captain }) => (
              <button
                key={captain.slug}
                type="button"
                aria-pressed={reading === captain.slug}
                onClick={() => {
                  read(captain.slug);
                }}
              >
                {captain.alias}
              </button>
            ))}
          </div>
          <div ref={pair} className="duel-pair is-read">
            {sides.map(({ captain, team }, index) => {
              const other = sides[1 - index]?.captain;
              const chosen = duel.my_vote === captain.slug;
              return (
                <div
                  key={captain.slug}
                  className="duel-half"
                  data-reading={reading === captain.slug || undefined}
                >
                  {team.map(({ author }) => {
                    const text = duel.texts.find((entry) => entry.author_slug === author.slug);
                    const long = text ? isLong(text.body) : false;
                    const open = unfolded.includes(author.slug);
                    return text ? (
                      <section
                        key={author.slug}
                        className="duel-poem"
                        data-chosen={chosen || undefined}
                        data-folded={(long && !open) || undefined}
                      >
                        <h2>{text.title}</h2>
                        <p className="duel-byline">
                          <Link to={`/authors/${author.slug}`}>{author.alias}</Link>
                        </p>
                        <p className="duel-verse">
                          <Ornamented text={text.body} />
                        </p>
                        {long ? (
                          <button
                            type="button"
                            className="duel-unfold"
                            aria-expanded={open}
                            onClick={(event) => {
                              // Folding back from far below would leave the reader past the text.
                              if (open)
                                event.currentTarget
                                  .closest('section')
                                  ?.scrollIntoView({ block: 'start' });
                              setUnfolded(
                                open
                                  ? unfolded.filter((slug) => slug !== author.slug)
                                  : [...unfolded, author.slug],
                              );
                            }}
                          >
                            {open ? 'Згорнути' : 'Читати повністю'}
                            <span aria-hidden="true">{open ? ' ↑' : ' ↓'}</span>
                          </button>
                        ) : null}
                      </section>
                    ) : (
                      <section key={author.slug} className="duel-poem is-blank">
                        <p>{author.alias} не подає тексту: аркуш лишився чистим.</p>
                      </section>
                    );
                  })}
                  {other ? (
                    <button
                      type="button"
                      className="duel-next"
                      onClick={() => {
                        read(other.slug);
                      }}
                    >
                      Читати ще: {other.alias} <span aria-hidden="true">→</span>
                    </button>
                  ) : null}
                  {duel.can_vote ? (
                    <Button
                      look="secondary"
                      className="justify-self-center"
                      disabled={move.isPending}
                      onClick={() => {
                        move.mutate({ do: 'vote', author_slug: captain.slug });
                      }}
                    >
                      {teams ? 'Голосую за команду' : 'Голосую за'}: {captain.alias}
                    </Button>
                  ) : chosen ? (
                    <p className="duel-mine">❦ Твій голос тут.</p>
                  ) : null}
                </div>
              );
            })}
          </div>
          {duel.my_role ? <Voters id={duel.id} team={teams} /> : null}
        </>
      ) : null}

      {duel.phase === 'pending' && me?.slug === duel.challenger.slug ? (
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

/** Before it starts: who has agreed, the answer of whoever is called, and a captain's empty places. */
function Pending({
  duel,
  move,
  mine,
}: {
  duel: Duel;
  move: ReturnType<typeof useMove>;
  mine: string | undefined;
}) {
  const captain = mine === duel.opponent.slug;
  const [team, setTeam] = useState<string[]>(() =>
    Array.from({ length: duel.team_size - 1 }, () => ''),
  );
  const [called, setCalled] = useState('');
  const own = duel.my_role ? sideOf(duel, duel.my_role) : [];
  const vacant = duel.can_gather && own.length < duel.team_size;
  const teams = duel.team_size > 1;
  return (
    <div className="duel-note">
      <p>
        {duel.can_answer
          ? captain
            ? 'Рукавичка біля твоїх ніг. Піднімеш?'
            : 'Тебе кличуть у команду. Станеш поруч?'
          : teams
            ? 'Команди збираються. Почнемо, коли погодяться всі.'
            : 'Рукавичку кинуто. Чекаємо, чи її піднімуть.'}
      </p>
      {teams ? (
        <ul aria-label="Хто вже погодився" className="duel-roll">
          {[...sideOf(duel, 'challenger'), ...sideOf(duel, 'opponent')].map((member) => (
            <li key={member.author.slug} data-done={member.accepted || undefined}>
              <span>
                {member.author.alias}
                {member.captain ? ' (капітан)' : ''}: {member.accepted ? 'у грі' : 'ще думає'}
              </span>
              {duel.can_gather && !member.captain && member.side === duel.my_role ? (
                <Button
                  look="quiet"
                  disabled={move.isPending}
                  aria-label={`Прибрати з команди: ${member.author.alias}`}
                  onClick={() => {
                    move.mutate({ do: 'release', slug: member.author.slug });
                  }}
                >
                  Прибрати
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {vacant ? (
        <form
          aria-label="Покликати в команду"
          className="duel-gather"
          onSubmit={(event) => {
            event.preventDefault();
            move.mutate(
              { do: 'call', slug: slugOf(called) },
              {
                onSuccess: () => {
                  setCalled('');
                },
              },
            );
          }}
        >
          <PersonField label="Вільне місце у твоїй команді" slug={called} onChange={setCalled} />
          <Button type="submit" busy={move.isPending}>
            Покликати
          </Button>
        </form>
      ) : null}
      {duel.can_answer && !teams ? (
        <>
          <Writing
            title=""
            body=""
            titleOptional
            busy={move.isPending}
            saved={false}
            hint={
              duel.stake
                ? `Надсилаючи текст, ти ставиш ${String(duel.stake)} ✦. Переможець забирає обидві ставки.`
                : 'Надіслав — і дуель уже в читачів.'
            }
            action="Надіслати відповідь"
            onSave={(title, body) => {
              move.mutate({ do: 'accept', teammates: [], title, body });
            }}
          />
          <Button
            look="quiet"
            className="justify-self-center"
            disabled={move.isPending}
            onClick={() => {
              move.mutate({ do: 'decline' });
            }}
          >
            Відхилити
          </Button>
        </>
      ) : null}
      {duel.can_answer && teams ? (
        <form
          aria-label="Відповідь на виклик"
          className="duel-gather"
          onSubmit={(event) => {
            event.preventDefault();
            move.mutate({ do: 'accept', teammates: captain ? team.map(slugOf) : [] });
          }}
        >
          {captain ? <TeamFields team={team} onChange={setTeam} /> : null}
          <div className="flex flex-wrap justify-center gap-3">
            <Button type="submit" busy={move.isPending}>
              {captain ? 'Прийняти виклик' : 'Стати в команду'}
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
        </form>
      ) : null}
    </div>
  );
}
