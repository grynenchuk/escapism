import './book-tools.css';

import { useQuery } from '@tanstack/react-query';
import { Drama, Map as MapIcon, NotebookPen, X } from 'lucide-react';
import { lazy, Suspense, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router';

import { api, unwrap } from '@/shared/api/client';
import { Loader } from '@/shared/components/Loader';

const Board = lazy(async () => ({ default: (await import('./CharactersPage')).Board }));
const Plot = lazy(async () => ({ default: (await import('./PlotPage')).Plot }));

const PANELS = [
  { id: 'characters', label: 'Персонажі', icon: Drama, page: '/author/characters' },
  { id: 'plot', label: 'Сюжетна карта', icon: MapIcon, page: '/author/plot' },
] as const;

type PanelId = (typeof PANELS)[number]['id'];

/** The tools of one book beside its text: they open in a side panel, so writing is not left. */
export function BookTools({ workId }: { workId: string }) {
  const [open, setOpen] = useState<PanelId | null>(null);
  // A panel once opened stays mounted: a half-filled card is still there on the way back.
  const [visited, setVisited] = useState<PanelId[]>([]);
  const work = useQuery({
    queryKey: ['my-work', workId],
    enabled: visited.includes('characters'),
    queryFn: () =>
      unwrap(api.GET('/api/v1/me/works/{work_id}', { params: { path: { work_id: workId } } })),
  });
  const show = (id: PanelId) => {
    setOpen(id);
    setVisited((seen) => (seen.includes(id) ? seen : [...seen, id]));
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      // A question asked over the panel closes first, by itself.
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) setOpen(null);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="book-tools" role="toolbar" aria-label="Інструменти книжки">
      {PANELS.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          type="button"
          aria-expanded={open === id}
          onClick={() => {
            if (open === id) setOpen(null);
            else show(id);
          }}
        >
          <Icon aria-hidden="true" size={15} /> {label}
        </button>
      ))}
      {/* A new tab, so the text stays where it is. */}
      <Link to="/author/notes" target="_blank" rel="noopener">
        <NotebookPen aria-hidden="true" size={15} /> Нотатник
      </Link>
      {createPortal(
        // Outside the editor's form: the tools have forms of their own.
        <aside
          className="book-panel"
          aria-label="Інструмент книжки"
          hidden={!open}
          // Events of a portal still reach the editor in React: its form must not take these.
          onSubmit={(event) => {
            event.stopPropagation();
          }}
        >
          <header>
            <h2>{PANELS.find((panel) => panel.id === open)?.label}</h2>
            <Link to={`${PANELS.find((panel) => panel.id === open)?.page ?? ''}?book=${workId}`}>
              На всю сторінку
            </Link>
            <button
              type="button"
              aria-label="Закрити панель"
              onClick={() => {
                setOpen(null);
              }}
            >
              <X aria-hidden="true" size={18} />
            </button>
          </header>
          <Suspense fallback={<Loader label="Відкриваємо…" />}>
            {visited.includes('characters') ? (
              <div hidden={open !== 'characters'}>
                <Board workId={workId} title={work.data?.title || 'Без назви'} />
              </div>
            ) : null}
            {visited.includes('plot') ? (
              <div className="tool" hidden={open !== 'plot'}>
                <Plot workId={workId} />
              </div>
            ) : null}
          </Suspense>
        </aside>,
        document.body,
      )}
    </div>
  );
}
