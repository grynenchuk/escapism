import './draft.css';
import './characters.css';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Plus, Trash2, X } from 'lucide-react';
import { type CSSProperties, useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { Loader } from '@/shared/components/Loader';
import { Notice } from '@/shared/components/Notice';

type Character = components['schemas']['CharacterOut'];
type CharacterLink = components['schemas']['CharacterLinkOut'];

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
        <Board key={book.id} workId={book.id} />
      ) : (
        <p className="people-empty">
          Персонажі живуть у книжках. <Link to="/author#new">Почни книжку</Link>, і тут з’являться
          її герої.
        </p>
      )}
    </div>
  );
}

function Board({ workId }: { workId: string }) {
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

  return (
    <div className="people-layout">
      <section aria-label="Картки персонажів">
        {characters.length === 0 ? (
          <p className="people-empty">Ще нікого немає. Заповни першу картку.</p>
        ) : null}
        <ul className="people-grid">
          {characters.map((person) => (
            <li key={person.id}>
              <button
                type="button"
                className="people-card"
                style={{ '--c': person.color } as CSSProperties}
                aria-pressed={person.id === chosen}
                onClick={() => {
                  setChosen(person.id);
                }}
              >
                <strong>{person.name}</strong>
                <small>{[person.role, person.kind].filter(Boolean).join(' · ')}</small>
                <small>
                  Зв’язків:{' '}
                  {links.filter((l) => l.from_id === person.id || l.to_id === person.id).length}
                </small>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <aside className="people-panel" aria-label="Картка персонажа">
        <header className="people-actions">
          <h2>{current ? current.name : 'Новий персонаж'}</h2>
          {current ? (
            <button
              type="button"
              className="feed-ghost"
              onClick={() => {
                setChosen(null);
              }}
            >
              <Plus aria-hidden="true" size={15} /> Новий
            </button>
          ) : null}
        </header>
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
        Ім’я
        <input value={fields.name} maxLength={120} required onChange={set('name')} />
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
          Колір
          <input type="color" value={fields.color} onChange={set('color')} />
        </label>
      </div>
      <label>
        Характер і зовнішність
        <textarea value={fields.description} maxLength={3000} onChange={set('description')} />
      </label>
      <label>
        Арка: як змінюється впродовж книжки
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
