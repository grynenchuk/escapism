import './poems.css';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';

import { SystemPanel } from '@/features/shell/SystemPanel';

import { keepShare, readShare } from './reading';
import { Verse } from './Verse';

export interface ReadPoem {
  id: string;
  title: string;
  body: string;
  author?: ReactNode;
}

/** One poem at a time in the system window, with the way to the others. The page behind stays put. */
export function PoemReader({
  poems,
  at,
  onAt,
  actions,
}: {
  poems: ReadPoem[];
  at: string;
  onAt: (id: string | null) => void;
  /** What a reader can do with the poem, kept in reach at the bottom. */
  actions?: (id: string) => ReactNode;
}) {
  const index = poems.findIndex((poem) => poem.id === at);
  const poem = poems[index];
  const box = useRef<HTMLDivElement>(null);
  const [share, setShare] = useState(0);
  const previous = poems[index - 1];
  const next = poems[index + 1];

  const measure = () => {
    const node = box.current;
    if (!node) return 0;
    const room = node.scrollHeight - node.clientHeight;
    return room > 0 ? Math.min(1, node.scrollTop / room) : 1;
  };

  // The window opens after this component is first drawn, so the place is restored a frame later.
  useLayoutEffect(() => {
    const frame = requestAnimationFrame(() => {
      const node = box.current;
      if (!node) return;
      node.scrollTop = readShare(at) * (node.scrollHeight - node.clientHeight);
      setShare(measure());
      node.focus({ preventScroll: true });
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [at]);

  useEffect(() => {
    const step = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLSelectElement) return;
      const to = event.key === 'ArrowLeft' ? previous : event.key === 'ArrowRight' ? next : null;
      if (to) onAt(to.id);
    };
    document.addEventListener('keydown', step);
    return () => {
      document.removeEventListener('keydown', step);
    };
  }, [previous, next, onAt]);

  const close = () => {
    onAt(null);
    // Back to the leaf of the poem last read, which may not be the one opened.
    requestAnimationFrame(() => {
      const leaf = document.getElementById(`poem-${at}`);
      leaf?.scrollIntoView({ block: 'nearest' });
      leaf?.focus({ preventScroll: true });
    });
  };

  if (!poem) return null;
  return (
    <SystemPanel open onClose={close} title={`Вірш ${String(index + 1)} з ${String(poems.length)}`}>
      <div className="poem-reader">
        <progress aria-label="Прочитано" max={1} value={share} />
        <div
          ref={box}
          className="poem-reader-text"
          // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
          tabIndex={0}
          onScroll={() => {
            const now = measure();
            setShare(now);
            keepShare(at, now);
          }}
        >
          <Verse heading="h3" title={poem.title} body={poem.body} author={poem.author} />
        </div>
        <div className="poem-reader-foot">
          {actions?.(at)}
          <div className="poem-reader-nav">
            <button
              type="button"
              aria-label="Попередній вірш"
              disabled={!previous}
              onClick={() => {
                if (previous) onAt(previous.id);
              }}
            >
              <ChevronLeft aria-hidden="true" size={20} />
            </button>
            <select
              aria-label="Перейти до вірша"
              value={at}
              onChange={(event) => {
                onAt(event.target.value);
              }}
            >
              {poems.map((item, number) => (
                <option key={item.id} value={item.id}>
                  {number + 1}. {item.title}
                </option>
              ))}
            </select>
            <button
              type="button"
              aria-label="Наступний вірш"
              disabled={!next}
              onClick={() => {
                if (next) onAt(next.id);
              }}
            >
              <ChevronRight aria-hidden="true" size={20} />
            </button>
          </div>
        </div>
      </div>
    </SystemPanel>
  );
}
