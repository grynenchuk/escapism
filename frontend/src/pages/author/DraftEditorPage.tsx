import './draft.css';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  BookOpen,
  Check,
  Clock,
  Eye,
  Maximize2,
  Minimize2,
  Save,
  Send,
  Trash2,
  Type,
} from 'lucide-react';
import { type CSSProperties, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';

import { useMe } from '@/features/auth/session';
import { PaperChoice } from '@/features/economy/PaperChoice';
import { hue } from '@/features/shell/AppShell';
import { isShortcut } from '@/shared/lib/shortcut';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { Loader } from '@/shared/components/Loader';
import { Notice } from '@/shared/components/Notice';
import { coverImage } from '@/shared/lib/coverImage';
import { useBack } from '@/shared/lib/useBack';

type WorkDraft = components['schemas']['WorkDraft'];
type Category = components['schemas']['CategoryOut'];

const FORMAT_LABEL = { post: 'Допис', article: 'Стаття', book: 'Книжка' } as const;

// Статус твору (чернетка чи опублікований) — окремо від стану збереження в шапці.
const STATUS_INFO = {
  draft: {
    label: 'Чернетка',
    hint: 'Видно лише тобі. Зберігається автоматично.',
  },
  published: {
    label: 'Опубліковано',
    hint: 'Бачать читачі. Зміни зберігай вручну кнопкою «Зберегти».',
  },
} as const;

function words(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

export function DraftEditorPage() {
  const { work_id: workId = '' } = useParams();
  const draft = useQuery({
    queryKey: ['my-work', workId],
    queryFn: () =>
      unwrap(api.GET('/api/v1/me/works/{work_id}', { params: { path: { work_id: workId } } })),
  });
  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: () => unwrap(api.GET('/api/v1/categories')),
  });
  if (draft.isPending) return <Loader full label="Відкриваємо чернетку…" />;
  if (draft.isError)
    return (
      <Notice tone="error" title="Не вдалося відкрити чернетку">
        <Link to="/author">Повернутися до майстерні</Link>
      </Notice>
    );
  return <DraftEditor work={draft.data} categories={categories.data ?? []} />;
}

function DraftEditor({ work, categories }: { work: WorkDraft; categories: Category[] }) {
  const person = useMe().data;
  const client = useQueryClient();
  const navigate = useNavigate();
  const back = useBack('/author');
  const [title, setTitle] = useState(work.title);
  const [summary, setSummary] = useState(work.summary);
  const [body, setBody] = useState(work.body);
  const [categoryId, setCategoryId] = useState(work.category_id ?? '');
  const [tags, setTags] = useState(work.tags.join(', '));
  const [focus, setFocus] = useState(false);
  const [saved, setSaved] = useState({
    title: work.title,
    summary: work.summary,
    body: work.body,
    categoryId: work.category_id ?? '',
    tags: work.tags.join(', '),
  });
  const dirty =
    title !== saved.title ||
    summary !== saved.summary ||
    body !== saved.body ||
    categoryId !== saved.categoryId ||
    tags !== saved.tags;
  const snapshot = { title, summary, body, categoryId, tags };

  const save = useMutation({
    mutationFn: (changes: typeof snapshot) =>
      unwrap(
        api.PATCH('/api/v1/manage/works/{work_id}', {
          params: { path: { work_id: work.id } },
          body: {
            title: changes.title,
            summary: changes.summary,
            body: changes.body,
            category_id: changes.categoryId,
            tags: changes.tags.split(',').filter((tag) => tag.trim()),
          },
        }),
      ),
    onSuccess: async (updated, changes) => {
      setSaved(changes);
      client.setQueryData(['my-work', work.id], updated);
      await client.invalidateQueries({ queryKey: ['my-works'] });
    },
  });
  const cover = useMutation({
    mutationFn: (file: File | null) => {
      const params = { path: { work_id: work.id } };
      return unwrap(
        file
          ? api.PUT('/api/v1/manage/works/{work_id}/cover', {
              params,
              // The picture itself is the body.
              body: '',
              bodySerializer: () => file,
              headers: { 'Content-Type': file.type },
            })
          : api.DELETE('/api/v1/manage/works/{work_id}/cover', { params }),
      );
    },
    onSuccess: async (updated) => {
      client.setQueryData(['my-work', work.id], updated);
      await client.invalidateQueries({ queryKey: ['my-works'] });
    },
  });
  const remove = useMutation({
    mutationFn: () =>
      unwrap(
        api.DELETE('/api/v1/manage/works/{work_id}', { params: { path: { work_id: work.id } } }),
      ),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['my-works'] });
      await navigate('/author');
    },
  });
  const publish = useMutation({
    mutationFn: () =>
      unwrap(
        api.POST('/api/v1/manage/works/{work_id}/publish', {
          params: { path: { work_id: work.id } },
        }),
      ),
    onSuccess: async (published) => {
      await client.invalidateQueries({ queryKey: ['my-works'] });
      await navigate(`/works/${published.slug}`);
    },
  });

  const { mutate, isPending: saving, isError: failed } = save;

  // Drafts save as you write. Published work stays manual so edits are deliberate.
  useEffect(() => {
    if (work.status !== 'draft' || !dirty || saving || failed) return;
    const timer = window.setTimeout(() => {
      mutate({ title, summary, body, categoryId, tags });
    }, 1_200);
    return () => {
      window.clearTimeout(timer);
    };
  }, [body, categoryId, dirty, failed, saving, mutate, summary, tags, title, work.status]);

  // Ctrl/Cmd+S saves immediately, Esc leaves focus mode.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (isShortcut(event, 's')) {
        event.preventDefault();
        if (dirty && !saving) mutate({ title, summary, body, categoryId, tags });
      }
      if (event.key === 'Escape') setFocus(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [body, categoryId, dirty, saving, mutate, summary, tags, title]);

  const count = words(body);
  const minutes = Math.max(1, Math.round(count / 200));
  const canPublish = Boolean(person?.may_publish_directly && person.is_public);
  const status = save.isPending
    ? 'Зберігаємо…'
    : save.isError
      ? 'Не вдалося зберегти'
      : dirty
        ? 'Є незбережені зміни'
        : save.isSuccess
          ? `Збережено о ${new Date(save.data.updated_at).toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' })}`
          : 'Усе збережено';

  return (
    <form
      className={`draft ${focus ? 'is-focus' : ''}`}
      onSubmit={(event) => {
        event.preventDefault();
        if (dirty && !save.isPending) save.mutate(snapshot);
      }}
    >
      <header className="draft-bar">
        <Link to="/author" onClick={back} className="draft-back" aria-label="До майстерні">
          <ArrowLeft aria-hidden="true" size={18} />
          <span>Майстерня</span>
        </Link>
        <span
          className={`draft-state ${dirty || save.isPending || save.isError ? 'is-dirty' : 'is-clean'}`}
          role="status"
        >
          {dirty || save.isPending || save.isError ? (
            <span className="draft-dot" />
          ) : (
            <Check aria-hidden="true" size={15} />
          )}
          {status}
        </span>
        <span className="draft-bar-gap" />
        <button
          type="button"
          className="draft-icon"
          aria-pressed={focus}
          aria-label={focus ? 'Вийти з режиму фокусу' : 'Режим фокусу'}
          title="Режим фокусу"
          onClick={() => {
            setFocus(!focus);
          }}
        >
          {focus ? (
            <Minimize2 aria-hidden="true" size={18} />
          ) : (
            <Maximize2 aria-hidden="true" size={18} />
          )}
        </button>
        <button
          type="submit"
          className="feed-pill draft-save"
          aria-keyshortcuts="Control+S Meta+S"
          disabled={save.isPending || !dirty}
        >
          <Save aria-hidden="true" size={16} /> Зберегти
        </button>
      </header>

      <div className="draft-layout">
        <div className="draft-paper">
          <section className="draft-sheet writing-paper" aria-label="Текст">
            <p className="draft-kicker">
              <span className="draft-chip">{FORMAT_LABEL[work.format]}</span>
              <span
                className={`draft-status-chip is-${work.status}`}
                title={STATUS_INFO[work.status].hint}
              >
                {STATUS_INFO[work.status].label}
              </span>
            </p>
            <label htmlFor="work-title" className="sr-only">
              Назва
            </label>
            <textarea
              id="work-title"
              className="draft-title"
              value={title}
              maxLength={180}
              required
              rows={1}
              placeholder="Назва твору"
              onChange={(event) => {
                if (save.isError) save.reset();
                setTitle(event.target.value.replace(/\n/g, ' '));
              }}
            />
            <label htmlFor="work-body" className="sr-only">
              Текст
            </label>
            <textarea
              id="work-body"
              className="draft-body"
              value={body}
              maxLength={200_000}
              placeholder="Почни з першого речення. Решта прийде сама…"
              onChange={(event) => {
                if (save.isError) save.reset();
                setBody(event.target.value);
              }}
            />
            <footer className="draft-count">
              <span>
                <Type aria-hidden="true" size={14} /> {count.toLocaleString('uk-UA')} слів
              </span>
              <span>
                <Clock aria-hidden="true" size={14} /> {minutes} хв читання
              </span>
              <span>{body.length.toLocaleString('uk-UA')} / 200 000 знаків</span>
            </footer>
          </section>
        </div>

        <aside className="draft-side" aria-label="Налаштування твору">
          <div className="draft-card">
            <span
              className={`feed-cover draft-cover ${work.cover_url ? 'has-picture' : ''}`}
              style={
                { '--h': hue(title || work.id), ...coverImage(work.cover_url) } as CSSProperties
              }
            >
              <span>{title || 'Без назви'}</span>
            </span>
            <label htmlFor="work-cover">Обкладинка (JPEG, PNG або WebP, до 8 МБ)</label>
            <input
              id="work-cover"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={cover.isPending}
              onChange={(event) => {
                const file = event.target.files?.[0];
                // Cleared, so that picking the same file again tries again.
                event.target.value = '';
                if (file) cover.mutate(file);
              }}
            />
            {cover.isPending ? <small role="status">Завантажуємо…</small> : null}
            {cover.isError ? <Notice tone="error" title={cover.error.message} /> : null}
            {work.cover_url ? (
              <button
                type="button"
                className="draft-delete"
                disabled={cover.isPending}
                onClick={() => {
                  cover.mutate(null);
                }}
              >
                <Trash2 aria-hidden="true" size={15} /> Прибрати обкладинку
              </button>
            ) : null}
            <label htmlFor="work-summary">Короткий опис</label>
            <textarea
              id="work-summary"
              value={summary}
              maxLength={800}
              rows={4}
              placeholder="Кілька речень, які покличуть читача"
              onChange={(event) => {
                if (save.isError) save.reset();
                setSummary(event.target.value);
              }}
            />
            <small className="draft-limit">{summary.length} / 800</small>
            <label htmlFor="work-category">Рубрика</label>
            <select
              id="work-category"
              value={categoryId}
              onChange={(event) => {
                if (save.isError) save.reset();
                setCategoryId(event.target.value);
              }}
            >
              <option value="">Без рубрики</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.label}
                </option>
              ))}
            </select>
            <label htmlFor="work-tags">Мітки</label>
            <input
              id="work-tags"
              value={tags}
              maxLength={300}
              placeholder="весна, місто — до восьми, через кому"
              onChange={(event) => {
                if (save.isError) save.reset();
                setTags(event.target.value);
              }}
            />
            {work.format === 'book' ? (
              <Link to={`/author/works/${work.id}/chapters`} className="feed-ghost">
                <BookOpen aria-hidden="true" size={15} /> Розділи книжки
              </Link>
            ) : null}
          </div>

          <PaperChoice />

          <div className="draft-card">
            <div className={`draft-status-block is-${work.status}`} role="note">
              <strong>
                {work.status === 'published' ? (
                  <Eye aria-hidden="true" size={15} />
                ) : (
                  <Clock aria-hidden="true" size={15} />
                )}
                {STATUS_INFO[work.status].label}
              </strong>
              <span>{STATUS_INFO[work.status].hint}</span>
            </div>
            {work.status === 'published' ? (
              <Link to={`/works/${work.slug}`} className="feed-ghost">
                <Eye aria-hidden="true" size={15} /> Як бачать читачі
              </Link>
            ) : canPublish ? (
              <button
                type="button"
                className="feed-pill"
                disabled={save.isPending || dirty || publish.isPending}
                title={dirty ? 'Спершу збережи зміни' : undefined}
                onClick={() => {
                  publish.mutate();
                }}
              >
                <Send aria-hidden="true" size={16} />
                {publish.isPending ? 'Публікуємо…' : 'Опублікувати'}
              </button>
            ) : (
              <p className="draft-note">
                Відкрий профіль, щоб читачі могли побачити опублікований текст.
                {person && !person.is_public ? (
                  <>
                    {' '}
                    <Link to="/account">Відкрити профіль</Link>
                  </>
                ) : null}
              </p>
            )}
            <button
              type="button"
              className="draft-delete"
              disabled={remove.isPending}
              onClick={() => {
                if (window.confirm('Видалити цю чернетку? Цю дію не можна скасувати.'))
                  remove.mutate();
              }}
            >
              <Trash2 aria-hidden="true" size={15} /> Видалити
            </button>
            <p className="draft-hint">
              {work.status === 'draft' ? 'Чернетка зберігається автоматично · ' : null}
              <kbd>Ctrl</kbd> + <kbd>S</kbd> — зберегти зараз
            </p>
          </div>

          {save.isError ? <Notice tone="error" title={save.error.message} /> : null}
          {remove.isError ? <Notice tone="error" title={remove.error.message} /> : null}
          {publish.isError ? <Notice tone="error" title={publish.error.message} /> : null}
        </aside>
      </div>
    </form>
  );
}
