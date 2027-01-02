import { useEffect, useState } from 'react';

const keyOf = (chat: string) => `escapism.pins-seen.${chat}`;

function load(chat: string): string[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(keyOf(chat)) ?? '[]');
    return Array.isArray(kept) ? kept.filter((id) => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function save(chat: string, ids: string[]): void {
  try {
    localStorage.setItem(keyOf(chat), JSON.stringify(ids));
  } catch {
    // Storage is blocked: the mark is cleared until the page is left.
  }
}

/**
 * Whether something was pinned in this chat since its list was last `open` in this browser. One chat for
 * the life of the component: another needs a `key` of its own.
 */
export function useFreshPins(chat: string, ids: string[], open: boolean): boolean {
  const [seen, setSeen] = useState(() => load(chat));
  const fresh = ids.some((id) => !seen.includes(id));
  // What arrives while the list is open is seen at once.
  if (open && fresh) setSeen(ids);
  const shown = ids.join(' ');
  useEffect(() => {
    if (open) save(chat, shown.split(' '));
  }, [open, chat, shown]);
  return fresh && !open;
}
