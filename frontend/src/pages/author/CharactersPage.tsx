import './draft.css';
import './characters.css';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Plus, Trash2, UserRound, X } from 'lucide-react';
import { type CSSProperties, useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import { api, unwrap } from '@/shared/api/client';
import { plural } from '@/shared/lib/plural';
import type { components } from '@/shared/api/schema';
import { Loader } from '@/shared/components/Loader';
import { Notice } from '@/shared/components/Notice';

type Character = components['schemas']['CharacterOut'];
type CharacterLink = components['schemas']['CharacterLinkOut'];

const CHARACTER_COLORS = [
  '#8B2938', '#C2414B', '#E4775B', '#D69A38', '#829447',
  '#3D8B78', '#3985A3', '#5367A8', '#8057A3', '#B45183',
  '#6E6258', '#343B4B',
];

const EMPTY = {
  name: '',
  role: '',
  kind: '',
  color: '#8b2938',
  description: '',
  arc: '',
};

export function CharactersPage() {
  const [search, setSearch] = useSearchParams();
  const works = useQuery({
    queryKey: ['my-works'],
    queryFn: () => unwrap(api.GET('/api/v1/me/works')),
  });

  if (works.isPending) return <Loader full label="Шукаємо твої книжки…" />;
  if (works.isError)
    return (
      <Notice tone="error" title={works.error.message}>
        <Link to="/author">Повернутися до майстерні</Link>
      </Notice>
    );

  const books = works.data.filter((work) => work.format === 'book');
  const book = books.find((item) => item.id === search.get('book')) ?? books[0];

  return (
    <div className="people">
      <header className="draft-bar">
        <Link to="/author" className="draft-back" aria-label="До майстерні">
          <ArrowLeft aria-hidden="true" size={18} />
          <span>До майстерні</span>
        </Link>
        <h1 className="draft-bar-gap">Персонажі</h1>
        {book ? (
          <label className="people-book">
            Книжка
            <select
              value={book.id}
              onChange={(event) => {
                setSearch({ book: event.target.value });
              }}
            >
              {books.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title || 'Без назви'}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </header>

      {book ? (
        <Board key={book.id} workId={book.id} title={book.title || 'Без назви'} />
      ) : (
        <section className="people-no-book">
          <span className="people-no-book-mark" aria-hidden="true">
            <UserRound size={25} />
          </span>
          <p className="people-eyebrow">Поки що чиста сторінка</p>
          <h2>У кожної історії є ті, хто її проживає</h2>
          <p>Створи книжку — і тут можна буде зібрати її героїв, їхні долі та зв’язки.</p>
          <Link to="/author#new" className="feed-pill">
            <Plus aria-hidden="true" size={16} /> Почати книжку
          </Link>
        </section>
      )}
    </div>
  );
}

function Board({ workId, title }: { workId: string; title: string }) {
  // null is a card that is not saved yet.
  const [chosen, setChosen] = useState<string | null>(null);
  const board = useQuery({
    queryKey: ['characters', workId],
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/me/works/{work_id}/characters', {
          params: { path: { work_id: workId } },
        }),
      ),
  });

  if (board.isPending) return <Loader label="Збираємо героїв…" />;
  if (board.isError) return <Notice tone="error" title={board.error.message} />;

  const { characters, links } = board.data;
  const current = characters.find((item) => item.id === chosen);
  const relationCount = links.length;

  return (
    <div className="people-board">
      <header className="people-intro">
        <div>
          <p className="people-eyebrow">Атлас історії</p>
          <h2>{title}</h2>
          <p className="people-lead">Обличчя, голоси й долі, з яких складається твій світ.</p>
        </div>
        <div className="people-counts" aria-label="Підсумок атласу">
          <span>
            <strong>{characters.length}</strong>{' '}
            {plural(characters.length, 'персонаж', 'персонажі', 'персонажів')}
          </span>
          <i aria-hidden="true" />
          <span>
            <strong>{relationCount}</strong>{' '}
            {plural(relationCount, 'зв’язок', 'зв’язки', 'зв’язків')}
          </span>
        </div>
      </header>

      <div className="people-layout">
        <section className="people-roster" aria-label="Картки персонажів">
          <header className="people-section-head">
            <div>
              <p className="people-eyebrow">Дійові особи</p>
              <h3>Ті, хто населяє цю історію</h3>
            </div>
            <span className="people-section-count">
              {String(characters.length).padStart(2, '0')}
            </span>
          </header>
          {characters.length === 0 ? (
            <div className="people-roster-empty">
              <span aria-hidden="true">✳</span>
              <p>Історія чекає на свого першого героя.</p>
              <small>Заповни картку праворуч — і він з’явиться тут.</small>
            </div>
          ) : null}
          <ul className="people-grid">
            {characters.map((person, index) => (
              <li key={person.id}>
                <button
                  type="button"
                  className="people-card"
                  style={{ '--c': person.color, '--i': index } as CSSProperties}
                  aria-pressed={person.id === chosen}
                  onClick={() => {
                    setChosen(person.id);
                  }}
                >
                  <span className="people-card-top">
                    <span className="people-avatar" aria-hidden="true">
                      {person.name.trim().charAt(0).toLocaleUpperCase('uk-UA') || '✳'}
                    </span>
                    <span className="people-card-mark" aria-hidden="true">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                  </span>
                  <strong>{person.name}</strong>
                  <small className="people-card-role">
                    {person.role || person.kind || 'Ще шукає своє місце'}
                  </small>
                  <span className="people-card-foot">
                    {person.kind && person.role ? <small>{person.kind}</small> : <small />}
                    {(() => {
                      const count = links.filter(
                        (link) => link.from_id === person.id || link.to_id === person.id,
                      ).length;
                      return (
                        <small>
                          {count} {plural(count, 'зв’язок', 'зв’язки', 'зв’язків')}
                        </small>
                      );
                    })()}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>

        <aside className="people-panel" aria-label="Картка персонажа">
          <header className="people-panel-head">
            <span className="people-panel-icon" aria-hidden="true">
              <UserRound size={18} />
            </span>
            <div>
              <p className="people-eyebrow">{current ? 'Портрет героя' : 'Нова сторінка'}</p>
              <h2>{current ? current.name : 'Новий персонаж'}</h2>
            </div>
            {current ? (
              <button
                type="button"
                className="feed-ghost people-new"
                onClick={() => {
                  setChosen(null);
                }}
              >
                <Plus aria-hidden="true" size={15} /> Додати
              </button>
            ) : null}
          </header>
          {!current ? (
            <p className="people-panel-note">
              Ім’я — перший штрих. Далі додай роль, прикмети й те, як зміниться його шлях.
            </p>
          ) : null}
          <CharacterForm
            key={current?.id ?? 'new'}
            workId={workId}
            character={current}
            onSaved={setChosen}
          />
          {current ? (
            <Links
              key={`links-${current.id}`}
              workId={workId}
              character={current}
              characters={characters}
              links={links}
            />
          ) : null}
        </aside>
      </div>
    </div>
  );
}

function CharacterForm({
  workId,
  character,
  onSaved,
}: {
  workId: string;
  character: Character | undefined;
  onSaved: (id: string | null) => void;
}) {
  const client = useQueryClient();
  const [fields, setFields] = useState(() => {
    if (!character) return EMPTY;
    const { name, role, kind, color, description, arc } = character;
    return { name, role, kind, color, description, arc };
  });
  const refresh = () => client.invalidateQueries({ queryKey: ['characters', workId] });
  const set = (name: keyof typeof EMPTY) => (event: { target: { value: string } }) => {
    const { value } = event.target;
    setFields((before) => ({ ...before, [name]: value }));
  };

  const save = useMutation({
    mutationFn: () =>
      unwrap(
        character
          ? api.PUT('/api/v1/manage/works/{work_id}/characters/{character_id}', {
              params: { path: { work_id: workId, character_id: character.id } },
              body: fields,
            })
          : api.POST('/api/v1/manage/works/{work_id}/characters', {
              params: { path: { work_id: workId } },
              body: fields,
            }),
      ),
    onSuccess: async (saved) => {
      await refresh();
      onSaved(saved.id);
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) =>
      unwrap(
        api.DELETE('/api/v1/manage/works/{work_id}/characters/{character_id}', {
          params: { path: { work_id: workId, character_id: id } },
        }),
      ),
    onSuccess: async () => {
      await refresh();
      onSaved(null);
    },
  });
  const error = save.error ?? remove.error;

  return (
    <form
      className="people-form"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
    >
      <label>
        <span>
          Ім’я <i>обов’язково</i>
        </span>
        <input
          value={fields.name}
          maxLength={120}
          required
          placeholder="Як його звати?"
          onChange={set('name')}
        />
      </label>
      <label>
        Роль у сюжеті
        <input
          value={fields.role}
          maxLength={120}
          placeholder="Головна героїня, антагоніст…"
          onChange={set('role')}
        />
      </label>
      <div className="people-pair">
        <label>
          Тип
          <input
            value={fields.kind}
            maxLength={60}
            placeholder="Людина, дух, місто…"
            onChange={set('kind')}
          />
        </label>
        <label>
          <span>
            Колір персонажа
            <i>Акцент у атласі</i>
          </span>
          <span className="people-color-control">
            <span className="people-color-options" aria-label="Готові кольори">
              {CHARACTER_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  className="people-color-option"
                  style={{ '--swatch': color } as CSSProperties}
                  aria-label={`Колір ${color}`}
                  aria-pressed={fields.color.toUpperCase() === color}
                  onClick={() => set('color')({ target: { value: color } })}
                />
              ))}
            </span>
            <span className="people-color-hex">
              <span>HEX</span>
              <input
                type="text"
                aria-label="HEX-код кольору персонажа"
                value={fields.color.toUpperCase()}
                maxLength={7}
                spellCheck={false}
                onChange={(event) => {
                  const value = event.target.value.toUpperCase();
                  if (/^#[0-9A-F]{0,6}$/.test(value)) set('color')({ target: { value } });
                }}
                onBlur={() => {
                  if (!/^#[0-9A-F]{6}$/.test(fields.color.toUpperCase())) set('color')({ target: { value: EMPTY.color } });
                }}
              />
            </span>
          </span>
        </label>
      </div>
      <label>
        Характер і зовнішність
        <textarea value={fields.description} maxLength={3000} onChange={set('description')} />
      </label>
      <label>
        Шлях персонажа
        <textarea value={fields.arc} maxLength={3000} onChange={set('arc')} />
      </label>
      {error ? <Notice tone="error" title={error.message} /> : null}
      <div className="people-actions">
        <button
          type="submit"
          className="feed-pill"
          disabled={save.isPending || !fields.name.trim()}
        >
          {save.isPending ? 'Зберігаємо…' : character ? 'Зберегти' : 'Додати персонажа'}
        </button>
        {character ? (
          <button
            type="button"
            className="draft-delete"
            disabled={remove.isPending}
            onClick={() => {
              if (window.confirm(`Видалити «${character.name}» і всі зв’язки з ним?`))
                remove.mutate(character.id);
            }}
          >
            <Trash2 aria-hidden="true" size={15} /> Видалити
          </button>
        ) : null}
      </div>
    </form>
  );
}

function Links({
  workId,
  character,
  characters,
  links,
}: {
  workId: string;
  character: Character;
  characters: Character[];
  links: CharacterLink[];
}) {
  const client = useQueryClient();
  const [to, setTo] = useState('');
  const [relation, setRelation] = useState('');
  const refresh = () => client.invalidateQueries({ queryKey: ['characters', workId] });
  const others = characters.filter((item) => item.id !== character.id);
  const mine = links.filter((l) => l.from_id === character.id || l.to_id === character.id);
  const name = (id: string) => characters.find((item) => item.id === id)?.name ?? '…';

  const add = useMutation({
    mutationFn: () =>
      unwrap(
        api.POST('/api/v1/manage/works/{work_id}/character-links', {
          params: { path: { work_id: workId } },
          body: { from_id: character.id, to_id: to, relation },
        }),
      ),
    onSuccess: async () => {
      setTo('');
      setRelation('');
      await refresh();
    },
  });
  const drop = useMutation({
    mutationFn: (id: string) =>
      unwrap(
        api.DELETE('/api/v1/manage/works/{work_id}/character-links/{link_id}', {
          params: { path: { work_id: workId, link_id: id } },
        }),
      ),
    onSuccess: refresh,
  });
  const error = add.error ?? drop.error;

  return (
    <section aria-label="Зв’язки">
      <h2>Зв’язки</h2>
      <ul className="people-links">
        {mine.map((link) => (
          <li key={link.id}>
            <span>
              {name(link.from_id)} → <em>{link.relation}</em> → {name(link.to_id)}
            </span>
            <button
              type="button"
              aria-label={`Прибрати зв’язок «${link.relation}»`}
              disabled={drop.isPending}
              onClick={() => {
                drop.mutate(link.id);
              }}
            >
              <X aria-hidden="true" size={15} />
            </button>
          </li>
        ))}
      </ul>
      {others.length === 0 ? (
        <p className="people-empty">Додай ще одного персонажа, щоб пов’язати їх.</p>
      ) : (
        <form
          className="people-link-form"
          onSubmit={(event) => {
            event.preventDefault();
            add.mutate();
          }}
        >
          <input
            aria-label={`Ким є ${character.name}`}
            placeholder={`${character.name} для когось — сестра, ворог…`}
            value={relation}
            maxLength={120}
            required
            onChange={(event) => {
              setRelation(event.target.value);
            }}
          />
          <select
            aria-label="Для кого"
            value={to}
            required
            onChange={(event) => {
              setTo(event.target.value);
            }}
          >
            <option value="">Для кого…</option>
            {others.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
          {error ? <Notice tone="error" title={error.message} /> : null}
          <button type="submit" className="feed-ghost" disabled={add.isPending}>
            <Plus aria-hidden="true" size={15} /> Додати зв’язок
          </button>
        </form>
      )}
    </section>
  );
}
