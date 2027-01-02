import './draft.css';
import './fit.css';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Plus, Send, Trash2, Undo2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';

import { refreshReading } from '@/features/works/refresh';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { Loader } from '@/shared/components/Loader';
import { Notice } from '@/shared/components/Notice';
import { FormatBar } from '@/shared/components/FormatBar';
import { RichField, type RichFieldElement } from '@/shared/components/RichField';
import { askConfirm } from '@/shared/popups/popups';

import { BookTools } from './BookTools';

type Chapter = components['schemas']['ChapterDraft'];

export function BookChaptersPage() {
  const { work_id: workId = '' } = useParams();
  const client = useQueryClient();
  const [search] = useSearchParams();
  const [chosen, setChosen] = useState<string | null>(search.get('chapter'));
  // A chapter with unsaved text is not left behind for another one.
  const [busy, setBusy] = useState(false);
  const key = ['chapters', workId];
  const chapters = useQuery({
    queryKey: key,
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/me/works/{work_id}/chapters', { params: { path: { work_id: workId } } }),
      ),
  });
  const create = useMutation({
    mutationFn: () =>
      unwrap(
        api.POST('/api/v1/manage/works/{work_id}/chapters', {
          params: { path: { work_id: workId } },
          body: { title: '' },
        }),
      ),
    onSuccess: async (chapter) => {
      await client.invalidateQueries({ queryKey: key });
      setChosen(chapter.id);
    },
  });

  if (chapters.isPending) return <Loader full label="Відкриваємо розділи…" />;
  if (chapters.isError)
    return (
      <Notice tone="error" title={chapters.error.message}>
        <Link to="/author">Повернутися до майстерні</Link>
      </Notice>
    );

  const current = chapters.data.find((chapter) => chapter.id === chosen) ?? chapters.data[0];

  return (
    <div className="draft">
      <header className="draft-bar">
        <Link to={`/author/works/${workId}`} className="draft-back" aria-label="До книжки">
          <ArrowLeft aria-hidden="true" size={18} />
          <span>До книжки</span>
        </Link>
        <h1 className="draft-bar-gap">Розділи книжки</h1>
        <button
          type="button"
          className="feed-pill draft-save"
          disabled={create.isPending || busy}
          onClick={() => {
            create.mutate();
          }}
        >
          <Plus aria-hidden="true" size={16} /> Новий розділ
        </button>
      </header>
      {create.isError ? <Notice tone="error" title={create.error.message} /> : null}
      <BookTools workId={workId} />

      {current ? (
        <div className="draft-layout">
          <ChapterEditor key={current.id} workId={workId} chapter={current} onBusy={setBusy} />
          <aside className="draft-side" aria-label="Зміст">
            <ol className="draft-card draft-chapters">
              {chapters.data.map((chapter) => (
                <li key={chapter.id}>
                  <button
                    type="button"
                    aria-current={chapter.id === current.id}
                    disabled={busy && chapter.id !== current.id}
                    onClick={() => {
                      setChosen(chapter.id);
                    }}
                  >
                    <span>{chapter.title || `Розділ ${String(chapter.position)}`}</span>
                    <small>{chapter.status === 'published' ? 'опубліковано' : 'чернетка'}</small>
                  </button>
                </li>
              ))}
            </ol>
          </aside>
        </div>
      ) : (
        <div className="draft-chapter-cta">
          <p>У книжці ще немає розділів.</p>
          <button
            type="button"
            className="feed-pill"
            disabled={create.isPending}
            onClick={() => {
              create.mutate();
            }}
          >
            <Plus aria-hidden="true" size={16} /> Почати перший розділ
          </button>
        </div>
      )}
    </div>
  );
}

function ChapterEditor({
  workId,
  chapter,
  onBusy,
}: {
  workId: string;
  chapter: Chapter;
  onBusy: (busy: boolean) => void;
}) {
  const client = useQueryClient();
  const [title, setTitle] = useState(chapter.title);
  const [body, setBody] = useState(chapter.body);
  const bodyField = useRef<RichFieldElement>(null);
  const [saved, setSaved] = useState({ title: chapter.title, body: chapter.body });
  const published = chapter.status === 'published';
  const dirty = title !== saved.title || body !== saved.body;
  const path = { work_id: workId, chapter_id: chapter.id };
  const refresh = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: ['chapters', workId] }),
      refreshReading(client),
    ]);

  const save = useMutation({
    mutationFn: (changes: typeof saved) =>
      unwrap(
        api.PATCH('/api/v1/manage/works/{work_id}/chapters/{chapter_id}', {
          params: { path },
          body: changes,
        }),
      ),
    onSuccess: async (_, changes) => {
      setSaved(changes);
      await refresh();
    },
  });
  const toggle = useMutation({
    mutationFn: () =>
      unwrap(
        published
          ? api.POST('/api/v1/manage/works/{work_id}/chapters/{chapter_id}/unpublish', {
              params: { path },
            })
          : api.POST('/api/v1/manage/works/{work_id}/chapters/{chapter_id}/publish', {
              params: { path },
            }),
      ),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: () =>
      unwrap(
        api.DELETE('/api/v1/manage/works/{work_id}/chapters/{chapter_id}', { params: { path } }),
      ),
    onSuccess: refresh,
  });

  const { mutate, isPending: saving, isError: failed } = save;
  // Drafts save as you write. A published chapter is saved by hand, so edits are deliberate.
  useEffect(() => {
    if (published || !dirty || saving || failed) return;
    const timer = window.setTimeout(() => {
      mutate({ title, body });
    }, 1_200);
    return () => {
      window.clearTimeout(timer);
    };
  }, [body, dirty, failed, mutate, published, saving, title]);

  useEffect(() => {
    onBusy(dirty || saving);
    if (!dirty && !saving) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
      onBusy(false);
    };
  }, [dirty, saving, onBusy]);

  const error = save.error ?? toggle.error ?? remove.error;

  return (
    <section className="draft-sheet" aria-label="Текст розділу">
      <p className="draft-kicker" role="status">
        <span className="draft-chip">Розділ {chapter.position}</span>
        <span>
          {saving
            ? 'Зберігаємо…'
            : dirty
              ? 'Є незбережені зміни'
              : published
                ? 'Опубліковано: зміни побачать після «Зберегти».'
                : 'Усе збережено'}
        </span>
      </p>
      <label htmlFor="chapter-title" className="sr-only">
        Назва розділу
      </label>
      <input
        id="chapter-title"
        className="draft-title"
        value={title}
        maxLength={180}
        placeholder="Назва розділу"
        onChange={(event) => {
          if (save.isError) save.reset();
          setTitle(event.target.value);
        }}
      />
      <FormatBar
        field={bodyField}
        always
        links
        ornaments
        onChange={(next) => {
          if (save.isError) save.reset();
          setBody(next);
        }}
      />
      <RichField
        field={bodyField}
        aria-label="Текст розділу"
        id="chapter-body"
        className="draft-body"
        value={body}
        maxLength={200_000}
        placeholder="Почни розділ…"
        onChange={(next) => {
          if (save.isError) save.reset();
          setBody(next);
        }}
      />
      {error ? <Notice tone="error" title={error.message} /> : null}
      <footer className="draft-count">
        {published ? (
          <button
            type="button"
            className="feed-pill"
            disabled={!dirty || saving || !body.trim()}
            onClick={() => {
              save.mutate({ title, body });
            }}
          >
            Зберегти
          </button>
        ) : null}
        <button
          type="button"
          className="feed-ghost"
          disabled={dirty || saving || toggle.isPending || (!published && !body.trim())}
          onClick={() => {
            toggle.mutate();
          }}
        >
          {published ? (
            <Undo2 aria-hidden="true" size={15} />
          ) : (
            <Send aria-hidden="true" size={15} />
          )}
          {published ? 'У чернетки' : 'Опублікувати розділ'}
        </button>
        <button
          type="button"
          className="draft-delete"
          disabled={remove.isPending || saving}
          onClick={() => {
            void askConfirm({
              title: 'Видалити цей розділ?',
              message: 'Цю дію не можна скасувати.',
              confirmLabel: 'Видалити',
              danger: true,
            }).then((yes) => {
              if (yes) remove.mutate();
            });
          }}
        >
          <Trash2 aria-hidden="true" size={15} /> Видалити розділ
        </button>
      </footer>
    </section>
  );
}
