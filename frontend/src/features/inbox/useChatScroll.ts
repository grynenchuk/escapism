import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';

import { prefersReducedMotion } from '@/shared/motion';

const scrollToEnd = (el: HTMLElement | null) => {
  if (el) el.scrollTop = el.scrollHeight;
};
/** How much of the thread stays in sight above the line of the unread. */
const ABOVE = 56;
const scrollToUnread = (el: HTMLElement) => {
  const line = el.querySelector('[data-unread-line]');
  if (line)
    el.scrollTop += line.getBoundingClientRect().top - el.getBoundingClientRect().top - ABOVE;
};

/**
 * Keeps a thread at its foot while the reader is there or has just written; someone reading further up
 * is left in place and offered a way down (`away`).
 *
 * A chat with unread messages opens at the first of them, whose id is `unread`, and one opened from a
 * notification, with `?message=` in the address, at the message it speaks of. `ready` says that `unread`
 * will not change any more.
 */
export function useChatScroll(
  scroller: RefObject<HTMLElement | null>,
  lastId: string | undefined,
  lastMine: boolean,
  unread?: string,
  ready = true,
) {
  const atFoot = useRef(true);
  const [away, setAway] = useState(false);
  const { key, search } = useLocation();
  const asked = new URLSearchParams(search).get('message');
  const visited = useRef('');
  // A thread is opened at its place once: after that only the reader moves it.
  const placed = useRef(false);

  const look = () => {
    const el = scroller.current;
    if (!el) return;
    atFoot.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    setAway(!atFoot.current);
  };
  const toFoot = () => {
    scrollToEnd(scroller.current);
    atFoot.current = true;
    setAway(false);
  };

  useLayoutEffect(() => {
    if (atFoot.current || lastMine) scrollToEnd(scroller.current);
  }, [scroller, lastId, lastMine]);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el || !lastId) return;
    const visit = `${key}:${asked ?? ''}`;
    // It may come only with the next answer of the server: until then it is looked for again.
    if (asked && visited.current !== visit && showMessage(el, asked)) {
      visited.current = visit;
      placed.current = true;
      look();
      return;
    }
    if (!ready || !unread || placed.current) return;
    placed.current = true;
    scrollToUnread(el);
    look();
  });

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

  /** Another thread is shown in the same place: it opens at its own first unread message. */
  const again = () => {
    placed.current = false;
    toFoot();
  };

  return { away, toFoot, again, onScroll: look };
}

/** Brings a message into view and marks it for a moment; false when the thread does not hold it. */
export function showMessage(
  thread: Element,
  id: string,
  behavior: ScrollBehavior = 'auto',
): boolean {
  const target = thread.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(id)}"]`);
  if (!target) return false;
  target.scrollIntoView({ block: 'center', behavior: prefersReducedMotion() ? 'auto' : behavior });
  target.focus({ preventScroll: true });
  // Restarted for whoever comes to the same message again.
  target.classList.remove('is-asked');
  target.getBoundingClientRect();
  target.classList.add('is-asked');
  return true;
}

/** Brings the quoted message into view and marks it for a moment. */
export function jumpTo(from: Element, id: string) {
  const thread = from.closest('[data-thread]');
  if (thread) showMessage(thread, id, 'smooth');
}
