import './draft.css';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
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
import { hue } from '@/features/shell/AppShell';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { Loader } from '@/shared/components/Loader';
import { Notice } from '@/shared/components/Notice';
import { useBack } from '@/shared/lib/useBack';

type WorkDraft = components['schemas']['WorkDraft'];
type Category = components['schemas']['CategoryOut'];

const FORMAT_LABEL = { post: 'Допис', article: 'Стаття', book: 'Книжка' } as const;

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
  const [focus, setFocus] = useState(false);
  const [saved, setSaved] = useState({
    title: work.title,
    summary: work.summary,
    body: work.body,
    categoryId: work.category_id ?? '',
  });
  const dirty =
    title !== saved.title ||
    summary !== saved.summary ||
    body !== saved.body ||
    categoryId !== saved.categoryId;

  const save = useMutation({
    mutationFn: () =>
      unwrap(
        api.PATCH('/api/v1/manage/works/{work_id}', {
          params: { path: { work_id: work.id } },
          body: { title, summary, body, category_id: categoryId },
        }),
      ),
    onSuccess: async (updated) => {
      setSaved({ title, summary, body, categoryId });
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

  // Ctrl/Cmd+S saves, Esc leaves focus mode.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        if (!save.isPending) save.mutate();
      }
      if (event.key === 'Escape') setFocus(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [save]);

  const count = words(body);
  const minutes = Math.max(1, Math.round(count / 200));
  const canPublish = Boolean(person?.may_publish_directly && person.is_public);
  const status = save.isPending
    ? 'Зберігаємо…'
    : dirty
      ? 'Є незбережені зміни'
      : save.isSuccess
        ? 'Збережено'
        : 'Усе збережено';

  return (
    <form
      className={`draft ${focus ? 'is-focus' : ''}`}
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
    >
      <header className="draft-bar">
        <Link to="/author" onClick={back} className="draft-back" aria-label="До майстерні">
          <ArrowLeft aria-hidden="true" size={18} />
          <span>Майстерня</span>
        </Link>
        <span className={`draft-state ${dirty ? 'is-dirty' : 'is-clean'}`} role="status">
          {dirty || save.isPending ? (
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
        <button type="submit" className="feed-pill draft-save" disabled={save.isPending || !dirty}>
          <Save aria-hidden="true" size={16} /> Зберегти
        </button>
      </header>

      <div className="draft-layout">
        <section className="draft-sheet" aria-label="Текст">
          <p className="draft-kicker">
            <span className="draft-chip">{FORMAT_LABEL[work.format]}</span>
            {work.status === 'published' ? 'Опубліковано' : 'Чернетка'}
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

        <aside className="draft-side" aria-label="Налаштування твору">
          <div className="draft-card">
            <span
              className="feed-cover draft-cover"
              style={{ '--h': hue(title || work.id) } as CSSProperties}
            >
              <span>{title || 'Без назви'}</span>
            </span>
            <label htmlFor="work-summary">Короткий опис</label>
            <textarea
              id="work-summary"
              value={summary}
              maxLength={800}
              rows={4}
              placeholder="Кілька речень, які покличуть читача"
              onChange={(event) => {
                setSummary(event.target.value);
              }}
            />
            <small className="draft-limit">{summary.length} / 800</small>
            <label htmlFor="work-category">Рубрика</label>
            <select
              id="work-category"
              value={categoryId}
              onChange={(event) => {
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
          </div>

          <div className="draft-card">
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
                {!person?.may_publish_directly
                  ? 'Публікація пройде через редактора. Надсилання до редакційної черги — наступний крок.'
                  : 'Відкрий профіль, щоб читачі могли побачити опублікований текст.'}
                {person?.may_publish_directly && !person.is_public ? (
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
              <kbd>Ctrl</kbd> + <kbd>S</kbd> — зберегти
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
