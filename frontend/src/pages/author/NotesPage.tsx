import './draft.css';
import './tools.css';
import './fit.css';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Pin, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useBlocker } from 'react-router';

import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { Loader } from '@/shared/components/Loader';
import { Notice } from '@/shared/components/Notice';
import { searchTerm } from '@/shared/lib/search';
import { askConfirm } from '@/shared/popups/popups';

import { ToolsNav } from './ToolsNav';

type Note = components['schemas']['NoteOut'];

const UNSAVED = {
  title: 'Продовжити без збереження?',
  message: 'Незбережені зміни зникнуть.',
  confirmLabel: 'Продовжити',
  danger: true,
};

export function NotesPage() {
  const [chosen, setChosen] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [folder, setFolder] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const notes = useQuery({
    queryKey: ['notes'],
    queryFn: () => unwrap(api.GET('/api/v1/me/notes')),
  });
  const blocker = useBlocker(dirty);

  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    const asking = new AbortController();
    void askConfirm({ ...UNSAVED, signal: asking.signal }).then((yes) => {
      if (asking.signal.aborted) return;
      if (yes) blocker.proceed();
      else blocker.reset();
    });
    return () => {
      asking.abort();
    };
  }, [blocker]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
    };
  }, [dirty]);

  if (notes.isPending) return <Loader full label="Гортаємо нотатник…" />;
  if (notes.isError)
    return (
      <Notice tone="error" title={notes.error.message}>
        <Link to="/author">Повернутися до майстерні</Link>
      </Notice>
    );

  const all = notes.data;
  const folders = [...new Set(all.map((note) => note.folder).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, 'uk'),
  );
  // A folder that lost its last page is gone, so show everything again.
  const inFolder = folder !== null && folders.includes(folder) ? folder : null;
  const needle = searchTerm(query).toLocaleLowerCase('uk-UA');
  const shown = all
    .filter((note) => inFolder === null || note.folder === inFolder)
    .filter((note) => `${note.title} ${note.body}`.toLocaleLowerCase('uk-UA').includes(needle));
  const current = all.find((note) => note.id === chosen);
  const open = async (id: string | null) => {
    if (dirty && !(await askConfirm(UNSAVED))) return;
    setDirty(false);
    setChosen(id);
  };

  return (
    <div className="tool">
      <title>Нотатник — Escapism</title>
      <header className="draft-bar">
        <Link to="/author" className="draft-back" aria-label="До майстерні">
          <ArrowLeft aria-hidden="true" size={18} />
          <span>До майстерні</span>
        </Link>
        <h1 className="draft-bar-gap">Нотатник</h1>
      </header>
      <ToolsNav />

      <div className="notes-layout">
        <section className="tool-card" aria-label="Мої нотатки">
          <button
            type="button"
            className="feed-pill"
            onClick={() => {
              void open(null);
            }}
          >
            <Plus aria-hidden="true" size={16} /> Нова нотатка
          </button>
          <input
            type="search"
            className="tool-search"
            aria-label="Пошук у нотатках"
            placeholder="Знайти…"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
            }}
          />
          {folders.length > 0 ? (
            <div className="people-hints" role="group" aria-label="Папки">
              {[null, ...folders].map((name) => (
                <button
                  key={name ?? ''}
                  type="button"
                  className="feed-ghost"
                  aria-pressed={inFolder === name}
                  onClick={() => {
                    setFolder(name);
                  }}
                >
                  {name ?? 'Усі'}
                </button>
              ))}
            </div>
          ) : null}
          {shown.length === 0 ? (
            <p>
              {all.length === 0
                ? 'Тут житимуть ідеї, цитати й уривки. Бачиш їх лише ти.'
                : 'Нічого не знайшлося.'}
            </p>
          ) : null}
          <ul className="notes-list">
            {shown.map((note) => (
              <li key={note.id}>
                <button
                  type="button"
                  className="notes-item"
                  aria-current={note.id === chosen}
                  onClick={() => {
                    if (note.id !== chosen) void open(note.id);
                  }}
                >
                  <strong>
                    {note.pinned ? <Pin aria-label="Закріплена" size={13} /> : null}
                    {note.title}
                  </strong>
                  {note.body ? <span>{note.body.slice(0, 120)}</span> : null}
                  <small>
                    {[note.folder, new Date(note.updated_at).toLocaleDateString('uk-UA')]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section className="tool-card" aria-label="Сторінка">
          <NoteForm
            key={current?.id ?? 'new'}
            note={current}
            folders={folders}
            startFolder={inFolder ?? ''}
            onDirty={setDirty}
            onDone={setChosen}
          />
        </section>
      </div>
    </div>
  );
}

function NoteForm({
  note,
  folders,
  startFolder,
  onDirty,
  onDone,
}: {
  note: Note | undefined;
  folders: string[];
  startFolder: string;
  onDirty: (dirty: boolean) => void;
  onDone: (id: string | null) => void;
}) {
  const client = useQueryClient();
  const [initial] = useState(() => ({
    title: note?.title ?? '',
    body: note?.body ?? '',
    folder: note?.folder ?? startFolder,
    pinned: note?.pinned ?? false,
  }));
  const [saved, setSaved] = useState(initial);
  const [fields, setFields] = useState(initial);
  const set = (change: Partial<typeof initial>) => {
    const next = { ...fields, ...change };
    setFields(next);
    onDirty(JSON.stringify(next) !== JSON.stringify(saved));
  };
  const refresh = () => client.invalidateQueries({ queryKey: ['notes'] });

  const save = useMutation({
    mutationFn: () =>
      unwrap(
        note
          ? api.PUT('/api/v1/manage/notes/{note_id}', {
              params: { path: { note_id: note.id } },
              body: fields,
            })
          : api.POST('/api/v1/manage/notes', { body: fields }),
      ),
    onSuccess: async (result) => {
      setSaved(fields);
      onDirty(false);
      await refresh();
      onDone(result.id);
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) =>
      unwrap(api.DELETE('/api/v1/manage/notes/{note_id}', { params: { path: { note_id: id } } })),
    onSuccess: async () => {
      onDirty(false);
      await refresh();
      onDone(null);
    },
  });
  const error = save.error ?? remove.error;

  return (
    <form
      className="tool-form notes-page"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
    >
      <label>
        Заголовок
        <input
          value={fields.title}
          maxLength={180}
          required
          onChange={(event) => {
            set({ title: event.target.value });
          }}
        />
      </label>
      <label>
        Папка
        <input
          value={fields.folder}
          maxLength={60}
          list="note-folders"
          placeholder="Без папки"
          onChange={(event) => {
            set({ folder: event.target.value });
          }}
        />
        <datalist id="note-folders">
          {folders.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
      </label>
      <label>
        Текст
        <textarea
          value={fields.body}
          maxLength={20000}
          onChange={(event) => {
            set({ body: event.target.value });
          }}
        />
      </label>
      <label className="tool-check">
        <input
          type="checkbox"
          checked={fields.pinned}
          onChange={(event) => {
            set({ pinned: event.target.checked });
          }}
        />
        Закріпити вгорі
      </label>
      {error ? <Notice tone="error" title={error.message} /> : null}
      <div className="tool-actions">
        <button
          type="submit"
          className="feed-pill"
          disabled={save.isPending || !fields.title.trim()}
        >
          {save.isPending ? 'Зберігаємо…' : 'Зберегти'}
        </button>
        {note ? (
          <button
            type="button"
            className="draft-delete"
            disabled={remove.isPending}
            onClick={() => {
              void askConfirm({
                title: `Видалити «${note.title}»?`,
                confirmLabel: 'Видалити',
                danger: true,
              }).then((yes) => {
                if (yes) remove.mutate(note.id);
              });
            }}
          >
            <Trash2 aria-hidden="true" size={15} /> Видалити
          </button>
        ) : null}
      </div>
    </form>
  );
}
