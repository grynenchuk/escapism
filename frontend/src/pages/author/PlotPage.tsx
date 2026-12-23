import './draft.css';
import './tools.css';
import './fit.css';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowLeft, ArrowUp, Pencil, Plus, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { Loader } from '@/shared/components/Loader';
import { Notice } from '@/shared/components/Notice';
import { askConfirm } from '@/shared/popups/popups';

import { ToolsNav } from './ToolsNav';

type Node = components['schemas']['OutlineOut'];
type Kind = Node['kind'];

const KIND: Record<Kind, string> = { part: 'Частина', chapter: 'Глава', subchapter: 'Підглава' };
const CHILD: Partial<Record<Kind, Kind>> = { part: 'chapter', chapter: 'subchapter' };

/** What is open for writing: a new point under a parent, or an existing one. */
type Open = { kind: Kind; parent: string | null } | { id: string } | null;

export function PlotPage() {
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
    <div className="tool">
      <title>Сюжетна карта — Escapism</title>
      <header className="draft-bar">
        <Link to="/author" className="draft-back" aria-label="До майстерні">
          <ArrowLeft aria-hidden="true" size={18} />
          <span>До майстерні</span>
        </Link>
        <h1 className="draft-bar-gap">Сюжетна карта</h1>
        {book ? (
          <label className="tool-book">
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
      <ToolsNav />
      {book ? (
        <Plot key={book.id} workId={book.id} />
      ) : (
        <section className="tool-card">
          <h2>Спершу потрібна книжка</h2>
          <p>Карта сюжету належить книжці: створи її й повертайся планувати.</p>
          <div className="tool-actions">
            <Link to="/author#new" className="feed-pill">
              <Plus aria-hidden="true" size={16} /> Почати книжку
            </Link>
          </div>
        </section>
      )}
    </div>
  );
}

export function Plot({ workId }: { workId: string }) {
  const client = useQueryClient();
  const [open, setOpen] = useState<Open>(null);
  const key = ['outline', workId];
  const outline = useQuery({
    queryKey: key,
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/me/works/{work_id}/outline', { params: { path: { work_id: workId } } }),
      ),
  });
  const refresh = () => client.invalidateQueries({ queryKey: key });
  const move = useMutation({
    mutationFn: ({ id, direction }: { id: string; direction: 'up' | 'down' }) =>
      unwrap(
        api.POST('/api/v1/manage/works/{work_id}/outline/{node_id}/move', {
          params: { path: { work_id: workId, node_id: id } },
          body: { direction },
        }),
      ),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: (id: string) =>
      unwrap(
        api.DELETE('/api/v1/manage/works/{work_id}/outline/{node_id}', {
          params: { path: { work_id: workId, node_id: id } },
        }),
      ),
    onSuccess: refresh,
  });

  if (outline.isPending) return <Loader label="Розгортаємо карту…" />;
  if (outline.isError) return <Notice tone="error" title={outline.error.message} />;

  const nodes = outline.data;
  const busy = move.isPending || remove.isPending;
  const error = move.error ?? remove.error;
  const close = () => {
    setOpen(null);
  };

  const branch = (parent: string | null) => {
    const siblings = nodes.filter((node) => node.parent_id === parent);
    return siblings.map((node, at) => {
      const child = CHILD[node.kind];
      const editing = open && 'id' in open && open.id === node.id;
      const adding = open && 'parent' in open && open.parent === node.id;
      const nested = nodes.some((item) => item.parent_id === node.id);
      return (
        <li key={node.id}>
          <article className={`plot-node is-${node.kind}`} aria-label={node.title}>
            <small>{KIND[node.kind]}</small>
            {editing ? (
              <NodeForm workId={workId} node={node} onDone={close} />
            ) : (
              <>
                <h3>{node.title}</h3>
                {node.summary ? <p>{node.summary}</p> : null}
                <div className="tool-actions">
                  {child ? (
                    <button
                      type="button"
                      className="feed-ghost"
                      aria-label={`${KIND[child]} у «${node.title}»`}
                      onClick={() => {
                        setOpen({ kind: child, parent: node.id });
                      }}
                    >
                      <Plus aria-hidden="true" size={15} /> {KIND[child]}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="plot-icon"
                    aria-label={`Вище: ${node.title}`}
                    disabled={busy || at === 0}
                    onClick={() => {
                      move.mutate({ id: node.id, direction: 'up' });
                    }}
                  >
                    <ArrowUp aria-hidden="true" size={15} />
                  </button>
                  <button
                    type="button"
                    className="plot-icon"
                    aria-label={`Нижче: ${node.title}`}
                    disabled={busy || at === siblings.length - 1}
                    onClick={() => {
                      move.mutate({ id: node.id, direction: 'down' });
                    }}
                  >
                    <ArrowDown aria-hidden="true" size={15} />
                  </button>
                  <button
                    type="button"
                    className="plot-icon"
                    aria-label={`Редагувати: ${node.title}`}
                    onClick={() => {
                      setOpen({ id: node.id });
                    }}
                  >
                    <Pencil aria-hidden="true" size={15} />
                  </button>
                  <button
                    type="button"
                    className="plot-icon"
                    aria-label={`Видалити: ${node.title}`}
                    disabled={busy}
                    onClick={() => {
                      void askConfirm({
                        title: `Видалити «${node.title}»?`,
                        ...(nested ? { message: 'Разом із вкладеними пунктами.' } : {}),
                        confirmLabel: 'Видалити',
                        danger: true,
                      }).then((yes) => {
                        if (yes) remove.mutate(node.id);
                      });
                    }}
                  >
                    <Trash2 aria-hidden="true" size={15} />
                  </button>
                </div>
              </>
            )}
          </article>
          {nested || adding ? (
            <ul>
              {branch(node.id)}
              {adding ? (
                <li className="tool-card">
                  <NodeForm workId={workId} draft={open} onDone={close} />
                </li>
              ) : null}
            </ul>
          ) : null}
        </li>
      );
    });
  };

  return (
    <>
      <div className="plot-add">
        {(['part', 'chapter'] as const).map((kind) => (
          <button
            key={kind}
            type="button"
            className="feed-pill"
            onClick={() => {
              setOpen({ kind, parent: null });
            }}
          >
            <Plus aria-hidden="true" size={16} /> {KIND[kind]}
          </button>
        ))}
      </div>
      {error ? <Notice tone="error" title={error.message} /> : null}
      {open && 'parent' in open && open.parent === null ? (
        <section className="tool-card">
          <NodeForm key={open.kind} workId={workId} draft={open} onDone={close} />
        </section>
      ) : null}
      {nodes.length === 0 ? (
        <section className="tool-card">
          <p>
            Карта ще порожня. Додай частину або главу: план живе окремо від тексту книжки, і читачі
            його не бачать.
          </p>
        </section>
      ) : (
        <ul className="plot-tree">{branch(null)}</ul>
      )}
    </>
  );
}

function NodeForm({
  workId,
  node,
  draft,
  onDone,
}: {
  workId: string;
  node?: Node;
  draft?: { kind: Kind; parent: string | null };
  onDone: () => void;
}) {
  const client = useQueryClient();
  const [title, setTitle] = useState(node?.title ?? '');
  const [summary, setSummary] = useState(node?.summary ?? '');
  const save = useMutation({
    mutationFn: async () => {
      if (node)
        await unwrap(
          api.PUT('/api/v1/manage/works/{work_id}/outline/{node_id}', {
            params: { path: { work_id: workId, node_id: node.id } },
            body: { title, summary },
          }),
        );
      else if (draft)
        await unwrap(
          api.POST('/api/v1/manage/works/{work_id}/outline', {
            params: { path: { work_id: workId } },
            body: { kind: draft.kind, parent_id: draft.parent, title, summary },
          }),
        );
    },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['outline', workId] });
      onDone();
    },
  });

  // Once, when the form opens. A ref that focuses on every drawing would pull the typing back here.
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => {
    first.current?.focus();
  }, []);

  return (
    <form
      className="tool-form"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
    >
      <label>
        Назва
        <input
          value={title}
          maxLength={180}
          required
          ref={first}
          onChange={(event) => {
            setTitle(event.target.value);
          }}
        />
      </label>
      <label>
        Що тут відбувається
        <textarea
          value={summary}
          maxLength={3000}
          onChange={(event) => {
            setSummary(event.target.value);
          }}
        />
      </label>
      {save.isError ? <Notice tone="error" title={save.error.message} /> : null}
      <div className="tool-actions">
        <button type="submit" className="feed-pill" disabled={save.isPending || !title.trim()}>
          {save.isPending ? 'Зберігаємо…' : node ? 'Зберегти' : 'Додати до плану'}
        </button>
        <button type="button" className="feed-ghost" onClick={onDone}>
          Скасувати
        </button>
      </div>
    </form>
  );
}
