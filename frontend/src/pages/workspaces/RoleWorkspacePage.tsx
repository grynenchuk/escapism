import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';

import { WorkspaceFrame } from '@/features/workspaces/WorkspaceFrame';
import { useMe } from '@/features/auth/session';
import { Button } from '@/shared/components/Button';
import { Notice } from '@/shared/components/Notice';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';

import './workspaces.css';
import { Loader, Skeleton } from '@/shared/components/Loader';

export function AuthorWorkspacePage() {
  const client = useQueryClient();
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const [format, setFormat] = useState<'post' | 'article' | 'book'>('post');
  const drafts = useQuery({
    queryKey: ['my-works'],
    queryFn: () => unwrap(api.GET('/api/v1/me/works')),
  });
  const create = useMutation({
    mutationFn: () => unwrap(api.POST('/api/v1/me/works', { body: { format, title } })),
    onSuccess: async (draft) => {
      setTitle('');
      await client.invalidateQueries({ queryKey: ['my-works'] });
      await navigate(`/author/works/${draft.id}`);
    },
  });

  return (
    <WorkspaceFrame>
      <header className="workspace-heading">
        <p className="reader-kicker">ТВОЯ ТВОРЧА МАЙСТЕРНЯ</p>
        <h1>Пиши й повертайся до чернеток.</h1>
        <p>Створюй твори, пиши в них і зберігай зміни у власному робочому просторі.</p>
      </header>
      <section className="workspace-section">
        <h2>Почати новий текст</h2>
        <form
          className="workspace-create"
          onSubmit={(event) => {
            event.preventDefault();
            create.mutate();
          }}
        >
          <label htmlFor="draft-title">Назва твору</label>
          <input
            id="draft-title"
            value={title}
            maxLength={180}
            required
            onChange={(event) => {
              setTitle(event.target.value);
            }}
          />
          <label htmlFor="draft-format">Тип твору</label>
          <select
            id="draft-format"
            value={format}
            onChange={(event) => {
              setFormat(event.target.value as typeof format);
            }}
          >
            <option value="post">Допись</option>
            <option value="article">Стаття</option>
            <option value="book">Книжка</option>
          </select>
          <Button type="submit" busy={create.isPending}>
            Створити й писати
          </Button>
        </form>
        {create.isError ? <p role="alert">{create.error.message}</p> : null}
      </section>
      <section className="workspace-section">
        <h2>Мої чернетки</h2>
        {drafts.isPending ? (
          <Skeleton variant="line" count={3} label="Завантажуємо чернетки…" />
        ) : null}
        {drafts.isError ? <Notice tone="error" title={drafts.error.message} /> : null}
        {drafts.data?.length ? (
          <div className="workspace-list">
            {drafts.data.map((work) => (
              <div className="workspace-list-item" key={work.id}>
                <div>
                  <strong>
                    <Link to={`/author/works/${work.id}`}>{work.title || 'Без назви'}</Link>
                  </strong>
                  <br />
                  <small>Оновлено {new Date(work.updated_at).toLocaleDateString('uk-UA')}</small>
                </div>
                <Link className="workspace-open-link" to={`/author/works/${work.id}`}>
                  Продовжити писати →
                </Link>
              </div>
            ))}
          </div>
        ) : null}
        {drafts.data?.length === 0 ? (
          <p className="text-quiet">Тут з’явиться перший текст, коли створиш чернетку.</p>
        ) : null}
      </section>
    </WorkspaceFrame>
  );
}

export function EditorWorkspacePage() {
  return (
    <WorkspaceFrame>
      <header className="workspace-heading">
        <p className="reader-kicker">РОБОЧИЙ ПРОСТІР РЕДАКЦІЇ</p>
        <h1>Тексти, що чекають на уважне читання.</h1>
        <p>
          Це твоя окрема стартова сторінка редактора. Черга рецензій і рішення щодо публікацій —
          наступний модуль після читацького каталогу.
        </p>
      </header>
      <section className="workspace-section">
        <h2>Редакційна черга</h2>
        <div className="workspace-empty">
          <p>Черга поданих творів ще не відкрита в новому застосунку.</p>
          <Link to="/read">Поки що переглянути опубліковані твори →</Link>
        </div>
      </section>
    </WorkspaceFrame>
  );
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
  if (draft.isPending)
    return (
      <WorkspaceFrame>
        <Loader full label="Відкриваємо чернетку…" />
      </WorkspaceFrame>
    );
  if (draft.isError)
    return (
      <WorkspaceFrame>
        <Notice tone="error" title="Не вдалося відкрити чернетку">
          <Link to="/author">Повернутися до майстерні</Link>
        </Notice>
      </WorkspaceFrame>
    );

  return <DraftEditor work={draft.data} categories={categories.data ?? []} />;
}

type WorkDraft = components['schemas']['WorkDraft'];
type Category = components['schemas']['CategoryOut'];

function DraftEditor({ work, categories }: { work: WorkDraft; categories: Category[] }) {
  const person = useMe().data;
  const client = useQueryClient();
  const navigate = useNavigate();
  const [title, setTitle] = useState(work.title);
  const [summary, setSummary] = useState(work.summary);
  const [body, setBody] = useState(work.body);
  const [categoryId, setCategoryId] = useState(work.category_id ?? '');
  const save = useMutation({
    mutationFn: () =>
      unwrap(
        api.PATCH('/api/v1/manage/works/{work_id}', {
          params: { path: { work_id: work.id } },
          body: { title, summary, body, category_id: categoryId },
        }),
      ),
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

  return (
    <WorkspaceFrame>
      <header className="workspace-heading">
        <p className="reader-kicker">ЧЕРНЕТКА · {work.format.toUpperCase()}</p>
        <h1>Твій текст.</h1>
        <p>Пиши у своєму темпі. Зміни збережуться після натискання кнопки внизу сторінки.</p>
      </header>
      <form
        className="draft-editor"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate();
        }}
      >
        <label htmlFor="work-title">Назва</label>
        <input
          id="work-title"
          value={title}
          maxLength={180}
          required
          onChange={(event) => {
            setTitle(event.target.value);
          }}
        />
        <label htmlFor="work-summary">Короткий опис</label>
        <textarea
          id="work-summary"
          value={summary}
          maxLength={800}
          rows={3}
          onChange={(event) => {
            setSummary(event.target.value);
          }}
        />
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
        <label htmlFor="work-body">Текст</label>
        <textarea
          id="work-body"
          className="draft-body"
          value={body}
          maxLength={200_000}
          rows={22}
          onChange={(event) => {
            setBody(event.target.value);
          }}
        />
        <div className="draft-editor-actions">
          <Button type="submit" busy={save.isPending}>
            Зберегти чернетку
          </Button>
          {person?.may_publish_directly && person.is_public ? (
            <Button
              type="button"
              disabled={save.isPending}
              busy={publish.isPending}
              onClick={() => {
                publish.mutate();
              }}
            >
              Опублікувати твір
            </Button>
          ) : null}
          <Button
            type="button"
            look="quiet"
            disabled={remove.isPending}
            onClick={() => {
              if (window.confirm('Видалити цю чернетку?')) remove.mutate();
            }}
          >
            Видалити
          </Button>
          <Link to="/author">Назад до моїх текстів</Link>
        </div>
        {save.isSuccess ? <Notice tone="success" title="Зміни збережено." /> : null}
        {save.isError ? <Notice tone="error" title={save.error.message} /> : null}
        {remove.isError ? <Notice tone="error" title={remove.error.message} /> : null}
        {publish.isError ? <Notice tone="error" title={publish.error.message} /> : null}
        {!person?.may_publish_directly ? (
          <p className="text-quiet">
            Щоб опублікувати твір, його має переглянути редактор. Надсилання до редакційної черги
            буде наступним кроком.
          </p>
        ) : !person.is_public ? (
          <p className="text-quiet">
            <Link to="/account">Відкрий профіль</Link>, щоб читачі могли побачити опублікований
            текст.
          </p>
        ) : null}
      </form>
    </WorkspaceFrame>
  );
}

export function ModeratorWorkspacePage() {
  const users = useQuery({
    queryKey: ['moderation', 'users'],
    queryFn: () =>
      unwrap(api.GET('/api/v1/admin/users', { params: { query: { limit: 10, sort: 'newest' } } })),
  });
  return (
    <WorkspaceFrame>
      <header className="workspace-heading">
        <p className="reader-kicker">МОДЕРАЦІЯ</p>
        <h1>Твоя черга спільноти.</h1>
        <p>Огляд облікових записів і доступні інструменти модерації.</p>
      </header>
      <section className="workspace-section">
        <h2>Нещодавні облікові записи</h2>
        {users.isPending ? (
          <Skeleton variant="line" count={4} label="Завантажуємо список…" />
        ) : null}
        {users.isError ? <Notice tone="error" title={users.error.message} /> : null}
        {users.data ? (
          <div className="workspace-list">
            {users.data.items.map((user) => (
              <div className="workspace-list-item" key={user.id}>
                <span>
                  <strong>{user.alias}</strong>
                  <br />
                  <small>{user.roles.join(', ')}</small>
                </span>
                <span className="workspace-status">{user.status}</span>
              </div>
            ))}
          </div>
        ) : null}
      </section>
    </WorkspaceFrame>
  );
}

export function AdministrationWorkspacePage() {
  const audit = useQuery({
    queryKey: ['administration', 'audit'],
    queryFn: () => unwrap(api.GET('/api/v1/admin/audit', { params: { query: { limit: 12 } } })),
  });
  return (
    <WorkspaceFrame>
      <header className="workspace-heading">
        <p className="reader-kicker">АДМІНІСТРУВАННЯ</p>
        <h1>Стан платформи й важливі зміни.</h1>
        <p>
          Окремий простір для адміністраторських інструментів. Доступні розділи з’являтимуться тут
          за мірою портання.
        </p>
      </header>
      <section className="workspace-section">
        <h2>Останні записи аудиту</h2>
        {audit.isPending ? (
          <Skeleton variant="line" count={4} label="Завантажуємо журнал…" />
        ) : null}
        {audit.isError ? <Notice tone="error" title={audit.error.message} /> : null}
        {audit.data ? (
          <div className="workspace-list">
            {audit.data.items.map((entry) => (
              <div className="workspace-list-item" key={entry.id}>
                <span>
                  <strong>{entry.action}</strong> · {entry.target_label || entry.target_type}
                  <br />
                  <small>{entry.actor_label}</small>
                </span>
                <time className="workspace-status" dateTime={entry.created_at}>
                  {new Date(entry.created_at).toLocaleString('uk-UA')}
                </time>
              </div>
            ))}
          </div>
        ) : null}
        {audit.data?.total === 0 ? <p className="text-quiet">У журналі поки немає подій.</p> : null}
      </section>
    </WorkspaceFrame>
  );
}
