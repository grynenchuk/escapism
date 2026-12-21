import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';

const scrollToEnd = (el: HTMLElement | null) => {
  if (el) el.scrollTop = el.scrollHeight;
};

/**
 * Keeps a thread at its foot while the reader is there or has just written; someone reading further up
 * is left in place and offered a way down (`away`).
 */
export function useChatScroll(
  scroller: RefObject<HTMLElement | null>,
  lastId: string | undefined,
  lastMine: boolean,
) {
  const atFoot = useRef(true);
  const [away, setAway] = useState(false);

  const toFoot = () => {
    scrollToEnd(scroller.current);
    atFoot.current = true;
    setAway(false);
  };

  useLayoutEffect(() => {
    if (atFoot.current || lastMine) scrollToEnd(scroller.current);
  }, [scroller, lastId, lastMine]);

  // The keyboard or a taller field must not hide the last line.
  useEffect(() => {
    const el = scroller.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(() => {
      if (atFoot.current) scrollToEnd(el);
    });
    watch.observe(el);
    return () => {
      watch.disconnect();
    };
  }, [scroller]);

  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    atFoot.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    setAway(!atFoot.current);
  };

  return { away, toFoot, onScroll };
}

/** Brings the quoted message into view and marks it for a moment. */
export function jumpTo(from: Element, id: string) {
  const target = from
    .closest('[data-thread]')
    ?.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(id)}"]`);
  if (!target) return;
  target.scrollIntoView({ block: 'center', behavior: 'smooth' });
  target.focus({ preventScroll: true });
}
