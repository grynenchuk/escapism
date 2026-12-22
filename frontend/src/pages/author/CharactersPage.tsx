import './draft.css';
import './characters.css';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Drama, Plus, Swords, Trash2, Trophy, UserRound, X } from 'lucide-react';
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
  '#8B2938',
  '#C2414B',
  '#E4775B',
  '#D69A38',
  '#829447',
  '#3D8B78',
  '#3985A3',
  '#5367A8',
  '#8057A3',
  '#B45183',
  '#6E6258',
  '#343B4B',
];

const EMPTY = {
  name: '',
  role: '',
  kind: '',
  color: '#8b2938',
  description: '',
  arc: '',
};

const TOOLS = [
  { icon: Drama, title: 'Персонажі', to: '/author/characters' },
  { icon: Trophy, title: 'Досягнення', to: '/rewards' },
  { icon: Swords, title: 'Конкурси', to: '/contests' },
];

const ROLE_HINTS = [
  'Головна героїня',
  'Наставник',
  'Антагоніст',
  'Вірний друг',
  'Мандрівниця',
  'Тінь минулого',
];
const KIND_HINTS = ['Людина', 'Дух', 'Місто', 'Звір', 'Спогад', 'Божество'];
const RELATION_HINTS = ['сестра', 'ворог', 'наставник', 'кохання', 'давній друг', 'тінь'];
const EPIGRAPHS = [
  'Кожен герой починається з одного слова — і лишається в пам’яті, як мелодія.',
  'Імена — це ліхтарі, які ми розвішуємо над темними сторінками.',
  'Хто не має слабкості, той не має історії.',
  'Серед тисячі облич знайди те, що дивиться на тебе з кожного рядка.',
];

function epigraphFor(id: string) {
  let sum = 0;
  for (const char of id) sum += char.charCodeAt(0);
  return EPIGRAPHS[sum % EPIGRAPHS.length] ?? EPIGRAPHS[0];
}

function initialOf(name: string) {
  return name.trim().charAt(0).toLocaleUpperCase('uk-UA') || '✳';
}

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

      <nav className="people-tools" aria-label="Інструменти автора">
        {TOOLS.map(({ icon: Icon, title: name, to }) => (
          <Link key={to} to={to} aria-current={to === '/author/characters' ? 'page' : undefined}>
            <Icon aria-hidden="true" size={15} />
            {name}
          </Link>
        ))}
      </nav>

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
          <p className="people-epigraph">
            <span aria-hidden="true">❝</span> {epigraphFor(workId)}
          </p>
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
          {characters.length > 0 ? (
            <Constellation
              characters={characters}
              links={links}
              chosen={chosen}
              onPick={setChosen}
            />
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
                      {initialOf(person.name)}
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
            <li>
              <button
                type="button"
                className="people-card people-card-new"
                aria-pressed={chosen === null}
                onClick={() => {
                  setChosen(null);
                }}
              >
                <Plus aria-hidden="true" size={22} />
                <strong>Новий герой</strong>
                <small>Чиста сторінка чекає</small>
              </button>
            </li>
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

function Constellation({
  characters,
  links,
  chosen,
  onPick,
}: {
  characters: Character[];
  links: CharacterLink[];
  chosen: string | null;
  onPick: (id: string) => void;
}) {
  const W = 440;
  const H = 250;
  const total = characters.length;
  const spots = new Map<string, { x: number; y: number }>();
  characters.forEach((person, index) => {
    const angle = -Math.PI / 2 + (index / total) * Math.PI * 2;
    spots.set(
      person.id,
      total === 1
        ? { x: W / 2, y: H / 2 }
        : { x: W / 2 + Math.cos(angle) * W * 0.34, y: H / 2 + Math.sin(angle) * H * 0.31 },
    );
  });

  return (
    <figure className="people-sky">
      <svg
        viewBox={`0 0 ${String(W)} ${String(H)}`}
        role="group"
        aria-label="Сузір’я зв’язків між героями"
      >
        {links.map((link) => {
          const a = spots.get(link.from_id);
          const b = spots.get(link.to_id);
          if (!a || !b) return null;
          const cx = W / 2 + ((a.x + b.x) / 2 - W / 2) * 0.45;
          const cy = H / 2 + ((a.y + b.y) / 2 - H / 2) * 0.45;
          const lit = chosen === link.from_id || chosen === link.to_id;
          return (
            <g key={link.id} className={lit ? 'people-thread is-lit' : 'people-thread'}>
              <path
                d={`M${String(a.x)} ${String(a.y)} Q${String(cx)} ${String(cy)} ${String(b.x)} ${String(b.y)}`}
              />
              {lit ? (
                <text
                  x={(a.x + b.x + 2 * cx) / 4}
                  y={(a.y + b.y + 2 * cy) / 4 - 4}
                  textAnchor="middle"
                >
                  {link.relation}
                </text>
              ) : null}
            </g>
          );
        })}
        {characters.map((person) => {
          const spot = spots.get(person.id);
          if (!spot) return null;
          return (
            <g
              key={person.id}
              role="button"
              tabIndex={0}
              aria-label={person.name}
              aria-pressed={person.id === chosen}
              className={person.id === chosen ? 'people-star is-chosen' : 'people-star'}
              style={{ '--c': person.color } as CSSProperties}
              transform={`translate(${String(spot.x)} ${String(spot.y)})`}
              onClick={() => {
                onPick(person.id);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onPick(person.id);
                }
              }}
            >
              <circle className="people-star-halo" r="21" />
              <circle className="people-star-core" r="14" />
              <text className="people-star-letter" y="5" textAnchor="middle">
                {initialOf(person.name)}
              </text>
              <text className="people-star-name" y="34" textAnchor="middle">
                {person.name.length > 14 ? `${person.name.slice(0, 13)}…` : person.name}
              </text>
            </g>
          );
        })}
      </svg>
      <figcaption>
        {total === 1
          ? 'Одна зоря ще не сузір’я — приведи їй супутників.'
          : 'Сузір’я історії: торкнись зорі, щоб побачити, з ким її пов’язано.'}
      </figcaption>
    </figure>
  );
}

function Hints({
  items,
  value,
  onPick,
  label,
}: {
  items: string[];
  value: string;
  onPick: (value: string) => void;
  label: string;
}) {
  return (
    <span className="people-hints" role="group" aria-label={label}>
      {items.map((item) => (
        <button
          key={item}
          type="button"
          aria-pressed={value.toLocaleLowerCase('uk-UA') === item.toLocaleLowerCase('uk-UA')}
          onClick={() => {
            onPick(item);
          }}
        >
          {item}
        </button>
      ))}
    </span>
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
      <div className="people-portrait" style={{ '--c': fields.color } as CSSProperties}>
        <span className="people-portrait-initial" aria-hidden="true">
          {initialOf(fields.name)}
        </span>
        <div>
          <strong>{fields.name.trim() || 'Ще без імені'}</strong>
          <small>
            {[fields.role, fields.kind].filter(Boolean).join(' · ') || 'Роль і природа — згодом'}
          </small>
          <p>
            {fields.description.trim()
              ? `${fields.description.trim().slice(0, 96)}${fields.description.trim().length > 96 ? '…' : ''}`
              : 'Тут проступатиме його портрет — слово за словом.'}
          </p>
        </div>
      </div>
      <label>
        <span>
          Ім’я <i>обов’язково</i>
        </span>
        <input
          value={fields.name}
          maxLength={120}
          required
          placeholder="Як його кличуть, коли ніхто не чує?"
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
        <Hints
          label="Підказки ролі"
          items={ROLE_HINTS}
          value={fields.role}
          onPick={(value) => {
            set('role')({ target: { value } });
          }}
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
          <Hints
            label="Підказки типу"
            items={KIND_HINTS}
            value={fields.kind}
            onPick={(value) => {
              set('kind')({ target: { value } });
            }}
          />
        </label>
        <div className="people-field" role="group" aria-label="Колір персонажа">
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
                  onClick={() => {
                    set('color')({ target: { value: color } });
                  }}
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
                  if (!/^#[0-9A-F]{6}$/.test(fields.color.toUpperCase()))
                    set('color')({ target: { value: EMPTY.color } });
                }}
              />
            </span>
          </span>
        </div>
      </div>
      <label>
        <span>
          Характер і зовнішність
          <i>{fields.description.length}/3000</i>
        </span>
        <textarea
          value={fields.description}
          maxLength={3000}
          placeholder="Які в нього очі, коли він бреше? Чим пахне його плащ? Що він ховає за усмішкою…"
          onChange={set('description')}
        />
      </label>
      <label>
        <span>
          Шлях персонажа
          <i>{fields.arc.length}/3000</i>
        </span>
        <textarea
          value={fields.arc}
          maxLength={3000}
          placeholder="З чим він починає цю історію — і ким стає, коли згасне останнє світло?"
          onChange={set('arc')}
        />
      </label>
      {error ? <Notice tone="error" title={error.message} /> : null}
      {save.isSuccess ? (
        <p className="people-saved" role="status">
          ✦ Записано в атлас
        </p>
      ) : null}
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
          <Hints
            label="Підказки зв’язку"
            items={RELATION_HINTS}
            value={relation}
            onPick={setRelation}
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
