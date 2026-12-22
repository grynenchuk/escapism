import { type SyntheticEvent, useState } from 'react';

import { Button } from '@/shared/components/Button';
import { TextArea } from '@/shared/components/Field';
import { Notice } from '@/shared/components/Notice';
import { TextField } from '@/shared/components/TextField';

import {
  type Dossier,
  type Intent,
  type SimAction,
  type Simulator,
  useMove,
  useRestart,
  useSaveDossier,
  useSimWorks,
  WORKS_PER_PAGE,
} from './api';
import { Avatar } from './Avatar';
import { DossierFields, GOALS } from './dossier';

const signed = (value: number) => (value > 0 ? `+${String(value)}` : String(value));

function terms(action: SimAction) {
  return [
    `${String(action.time)} год`,
    `${signed(action.inspiration)} натхнення`,
    action.money ? `+${String(action.money)} ₴` : null,
    action.skill ? `+${String(action.skill)} майстерності` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

function WriteForm({
  topic,
  cost,
  busy,
  onSave,
  onClose,
}: {
  topic: string;
  cost: string;
  busy: boolean;
  onSave: (title: string, body: string) => void;
  onClose: () => void;
}) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  return (
    <form
      className="sim-panel sim-form"
      aria-labelledby="sim-write-title"
      onSubmit={(event: SyntheticEvent) => {
        event.preventDefault();
        if (title.trim()) onSave(title, body);
      }}
    >
      <div>
        <h2 id="sim-write-title">Час писати.</h2>
        <p className="sim-quiet">
          Тема для натхнення: <strong>{topic}</strong>. Можна написати й про своє.
        </p>
      </div>
      <TextField
        label="Назва твору"
        required
        maxLength={100}
        value={title}
        onChange={(event) => {
          setTitle(event.target.value);
        }}
      />
      <TextArea
        label="Твій текст"
        hint="Необов’язково"
        maxLength={12000}
        rows={10}
        value={body}
        onChange={(event) => {
          setBody(event.target.value);
        }}
      />
      <p className="sim-quiet">
        {cost}. Ігрова оцінка залежить від стану персонажа, а не оцінює твій текст.
      </p>
      <div className="sim-row">
        <Button type="submit" busy={busy}>
          Зберегти твір
        </Button>
        <Button
          look="quiet"
          onClick={() => {
            if ((!title && !body) || window.confirm('Повернутися без збереження цього твору?'))
              onClose();
          }}
        >
          Назад
        </Button>
      </div>
    </form>
  );
}

function Works() {
  const [page, setPage] = useState(0);
  const works = useSimWorks(page);
  if (works.isError) return <Notice tone="error" title={works.error.message} />;
  if (!works.data?.total) return null;
  const pages = Math.ceil(works.data.total / WORKS_PER_PAGE);
  return (
    <section className="sim-panel" aria-labelledby="sim-works-title">
      <h2 id="sim-works-title">Твої твори в грі · {works.data.total}</h2>
      <ul className="sim-works">
        {works.data.items.map((work) => (
          <li key={work.id}>
            <details>
              <summary>
                <strong>{work.title}</strong>
                <small>
                  тиждень {work.week}
                  {work.quality === null ? '' : ` · оцінка ${String(work.quality)}/100`}
                </small>
              </summary>
              <p className="sim-text">{work.body || 'Ігровий твір без власного тексту.'}</p>
            </details>
          </li>
        ))}
      </ul>
      {pages > 1 ? (
        <div className="sim-row">
          <Button
            look="secondary"
            disabled={page === 0}
            onClick={() => {
              setPage(page - 1);
            }}
          >
            Новіші
          </Button>
          <Button
            look="secondary"
            disabled={page >= pages - 1}
            onClick={() => {
              setPage(page + 1);
            }}
          >
            Старіші
          </Button>
        </div>
      ) : null}
    </section>
  );
}

function Profile({ game }: { game: Simulator }) {
  const { character } = game;
  const [editing, setEditing] = useState<Dossier | null>(null);
  const save = useSaveDossier();
  const goal = character.goal ? GOALS[character.goal as keyof typeof GOALS] : null;

  if (editing)
    return (
      <form
        className="sim-panel sim-form"
        onSubmit={(event: SyntheticEvent) => {
          event.preventDefault();
          save.mutate(editing, {
            onSuccess: () => {
              setEditing(null);
            },
          });
        }}
      >
        <div>
          <h2>Твоє літературне досьє</h2>
          <p className="sim-quiet">Можна змінити будь-коли без втрати прогресу.</p>
        </div>
        <DossierFields value={editing} onChange={setEditing} />
        {save.isError ? <Notice tone="error" title={save.error.message} /> : null}
        <div className="sim-row">
          <Button type="submit" busy={save.isPending}>
            Зберегти досьє
          </Button>
          <Button
            look="quiet"
            onClick={() => {
              setEditing(null);
            }}
          >
            Назад
          </Button>
        </div>
      </form>
    );

  return (
    <section className="sim-panel sim-profile" aria-label="Персонаж">
      <Avatar index={character.avatar_index} />
      <div>
        <h2>{character.nickname}</h2>
        <p className="sim-quiet">
          {[character.name, character.city, character.job].filter(Boolean).join(' · ')}
        </p>
        <p className="sim-quiet">
          {[character.direction === 'poetry' ? 'Поезія' : 'Проза', character.style, goal]
            .filter(Boolean)
            .join(' · ')}
        </p>
        {character.story ? <p className="sim-text">{character.story}</p> : null}
        <Button
          look="quiet"
          onClick={() => {
            setEditing({
              city: character.city as Dossier['city'],
              style: character.style as Dossier['style'],
              goal: character.goal as Dossier['goal'],
              avatar_index: character.avatar_index,
            });
          }}
        >
          Редагувати досьє
        </Button>
      </div>
    </section>
  );
}

export function Game({ game }: { game: Simulator }) {
  const move = useMove();
  const restart = useRestart();
  const [writing, setWriting] = useState(false);
  const { stats, event } = game;
  const make = (intent: Intent, onSuccess?: () => void) => {
    move.mutate({ intent, version: game.version }, onSuccess ? { onSuccess } : {});
  };
  const busy = move.isPending;
  const write = game.actions.find((action) => action.id === 'write');

  const numbers: [string, string][] = [
    ['Час', `${String(stats.hours)} год`],
    ['Натхнення', `${String(stats.inspiration)}/100`],
    ['Гроші', `${stats.money.toLocaleString('uk-UA')} ₴`],
    ['Майстерність', String(stats.skill)],
    ['Репутація', String(stats.reputation)],
    ['Харизма', String(stats.charisma)],
    ['Підписники', String(stats.followers)],
  ];

  return (
    <>
      <Profile game={game} />
      <dl className="sim-stats" aria-label={`Тиждень ${String(stats.week)}`}>
        {numbers.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p className="sim-message" role="status">
        {game.message}
      </p>
      {move.isError ? <Notice tone="error" title={move.error.message} /> : null}

      {writing && write ? (
        <WriteForm
          topic={game.topic}
          cost={terms(write)}
          busy={busy}
          onSave={(title, body) => {
            make({ type: 'action', action: 'write', title, body }, () => {
              setWriting(false);
            });
          }}
          onClose={() => {
            setWriting(false);
          }}
        />
      ) : (
        <section aria-labelledby="sim-actions-title">
          <h2 id="sim-actions-title">Тиждень {stats.week}: на що його витратиш?</h2>
          <ul className="sim-cards">
            {game.actions.map((action) => (
              <li key={action.id} className="sim-panel sim-card">
                <h3>{action.name}</h3>
                <p className="sim-quiet">{action.description}</p>
                <p>{terms(action)}</p>
                <p className="sim-quiet">
                  Зроблено {action.done} з {action.limit}
                  {action.blocked ? `. ${action.blocked}` : ''}
                </p>
                <Button
                  disabled={busy || action.blocked !== null}
                  aria-label={action.name}
                  onClick={() => {
                    if (action.id === 'write') setWriting(true);
                    else make({ type: 'action', action: action.id });
                  }}
                >
                  Обрати
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="sim-panel" aria-labelledby="sim-event-title">
        <p className="sim-quiet">Подія тижня</p>
        <h2 id="sim-event-title">{event.title}</h2>
        {event.done ? (
          <p className="sim-quiet">Подію цього тижня завершено.</p>
        ) : (
          <>
            <p>{event.text}</p>
            <div className="sim-choices">
              {event.choices.map((choice, index) => (
                <button
                  key={choice.label}
                  type="button"
                  className="sim-event-choice"
                  disabled={busy || choice.blocked !== null}
                  onClick={() => {
                    make({ type: 'event', choice: index });
                  }}
                >
                  <strong>{choice.label}</strong>
                  <small>{choice.cost}</small>
                  {choice.blocked ? <small>{choice.blocked}</small> : null}
                </button>
              ))}
            </div>
            <p className="sim-quiet">Якщо завершити тиждень без вибору, подія мине.</p>
          </>
        )}
      </section>

      <div className="sim-row">
        <Button
          busy={busy}
          onClick={() => {
            setWriting(false);
            make({ type: 'end_week' });
          }}
        >
          Завершити тиждень
        </Button>
        <Button
          look="quiet"
          busy={restart.isPending}
          onClick={() => {
            if (
              window.confirm(
                'Створити персонажа заново? Ігровий прогрес буде скинуто. Твори з гри залишаться.',
              )
            )
              restart.mutate();
          }}
        >
          Почати заново
        </Button>
      </div>
      {restart.isError ? <Notice tone="error" title={restart.error.message} /> : null}

      <Works />
      <p className="sim-quiet">Ігрові події та результати вигадані.</p>
    </>
  );
}
