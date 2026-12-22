import { type SyntheticEvent, useState } from 'react';

import { Button } from '@/shared/components/Button';
import { Notice } from '@/shared/components/Notice';
import { askConfirm } from '@/shared/popups/popups';

import {
  type Dossier,
  type Intent,
  type SimAction,
  type Simulator,
  useMove,
  useRestart,
  useSaveDossier,
} from './api';
import { Avatar } from './Avatar';
import { DossierFields, GOALS } from './dossier';
import { Works } from './Works';
import { WriteForm, WriteInvitation } from './WriteForm';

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
  const [fresh, setFresh] = useState<string | null>(null);
  const { stats, event } = game;
  const make = (intent: Intent, onSuccess?: () => void) => {
    move.mutate({ intent, version: game.version }, onSuccess ? { onSuccess } : {});
  };
  const busy = move.isPending;
  const write = game.actions.find((action) => action.id === 'write');
  const others = game.actions.filter((action) => action.id !== 'write');

  const numbers: [string, string][] = [
    ['Час', `${String(stats.hours)} год`],
    ['Натхнення', `${String(stats.inspiration)}/100`],
    ['Гроші', `${stats.money.toLocaleString('uk-UA')} ₴`],
    ['Майстерність', String(stats.skill)],
    ['Репутація', String(stats.reputation)],
    ['Харизма', String(stats.charisma)],
    ['Підписники', String(stats.followers)],
  ];

  // Writing takes the whole page: nothing else asks for attention until the text is saved or left.
  if (writing && write)
    return (
      <>
        {move.isError ? <Notice tone="error" title={move.error.message} /> : null}
        <WriteForm
          topic={game.topic}
          week={stats.week}
          cost={terms(write)}
          busy={busy}
          onSave={(title, body, sheet) => {
            make({ type: 'action', action: 'write', title, body, sheet }, () => {
              setFresh(title.trim());
              setWriting(false);
            });
          }}
          onClose={() => {
            setWriting(false);
          }}
        />
      </>
    );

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

      {write ? (
        <WriteInvitation
          topic={game.topic}
          week={stats.week}
          terms={terms(write)}
          progress={`Зроблено ${String(write.done)} з ${String(write.limit)}${write.blocked ? `. ${write.blocked}` : ''}`}
          disabled={busy || write.blocked !== null}
          onOpen={() => {
            setWriting(true);
          }}
        />
      ) : null}
      <section aria-labelledby="sim-actions-title">
        <h2 id="sim-actions-title">Тиждень {stats.week}: на що його витратиш?</h2>
        <ul className="sim-cards">
          {others.map((action) => (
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
                  make({ type: 'action', action: action.id });
                }}
              >
                Обрати
              </Button>
            </li>
          ))}
        </ul>
      </section>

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
            make({ type: 'end_week' });
          }}
        >
          Завершити тиждень
        </Button>
        <Button
          look="quiet"
          busy={restart.isPending}
          onClick={() => {
            void askConfirm({
              title: 'Створити персонажа заново?',
              message: 'Ігровий прогрес буде скинуто. Твори з гри залишаться.',
              confirmLabel: 'Почати заново',
              danger: true,
            }).then((yes) => {
              if (yes) restart.mutate();
            });
          }}
        >
          Почати заново
        </Button>
      </div>
      {restart.isError ? <Notice tone="error" title={restart.error.message} /> : null}

      <Works fresh={fresh} />
      <p className="sim-quiet">Ігрові події та результати вигадані.</p>
    </>
  );
}
