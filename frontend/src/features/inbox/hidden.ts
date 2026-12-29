import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

/*
 * «Видалити тільки в мене»: which messages this device no longer shows. The server is not told, so
 * everyone else, and the same person on another device, still sees them.
 */

const KEY = 'escapism.messages.hidden';
/** The oldest marks give way, so the list never outgrows the browser's storage. */
const MOST = 2000;
const UNDO_FOR = 8000;

function load(): ReadonlySet<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}

let hidden: ReadonlySet<string> = typeof localStorage === 'undefined' ? new Set() : load();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function keep(ids: string[]) {
  hidden = new Set(ids.slice(-MOST));
  try {
    localStorage.setItem(KEY, JSON.stringify([...hidden]));
  } catch {
    // A full or closed storage: the message stays hidden until the page is left.
  }
  listeners.forEach((listener) => {
    listener();
  });
}

export function hideMessage(id: string) {
  keep([...hidden, id]);
}

export function showMessage(id: string) {
  keep([...hidden].filter((other) => other !== id));
}

export function useHidden(): ReadonlySet<string> {
  return useSyncExternalStore(
    subscribe,
    () => hidden,
    () => hidden,
  );
}

/** A thread without what was removed here, quotes of the removed included. */
export function withoutHidden<T extends { id: string; reply_to?: { id: string } | null }>(
  messages: T[],
  gone: ReadonlySet<string>,
): T[] {
  return messages
    .filter((message) => !gone.has(message.id))
    .map((message) =>
      message.reply_to && gone.has(message.reply_to.id) ? { ...message, reply_to: null } : message,
    );
}

/** Removing from one's own view, with a short while to change one's mind. */
export function useHiding() {
  const gone = useHidden();
  const [last, setLast] = useState<string | null>(null);

  useEffect(() => {
    if (!last) return;
    const timer = window.setTimeout(() => {
      setLast(null);
    }, UNDO_FOR);
    return () => {
      window.clearTimeout(timer);
    };
  }, [last]);

  const hide = useCallback((id: string) => {
    hideMessage(id);
    setLast(id);
  }, []);
  const undo = last
    ? () => {
        showMessage(last);
        setLast(null);
      }
    : null;

  return { gone, hide, undo };
}
