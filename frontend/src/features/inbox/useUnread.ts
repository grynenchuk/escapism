import { useEffect, useRef, useState } from 'react';

interface Dated {
  id: string;
  mine: boolean;
  created_at: string;
}

/**
 * What was unread when the chat was opened. It stays so for the whole visit, although the server is told
 * at once that everything is read: the line above the first new message must not run away from the reader.
 *
 * `since` is until when it was read: null when there is nothing to call new, undefined while not known.
 * `fresh` says that the messages are what the server holds now, not what was kept from the last visit.
 */
export function useUnread(
  place: string,
  messages: Dated[],
  since: string | null | undefined,
  fresh: boolean,
) {
  const [kept, setKept] = useState<{ place: string; ids: string[] } | null>(null);
  const settled = kept?.place === place;
  const live = since
    ? messages
        .filter((message) => !message.mine && Date.parse(message.created_at) > Date.parse(since))
        .map((message) => message.id)
    : [];
  if (!settled && fresh && since !== undefined) setKept({ place, ids: live });
  const ids = settled ? kept.ids : live;
  return { ids, first: ids[0], settled };
}

/** How long a new message stays on the screen before it counts as looked at. */
const LOOK = 1400;

/** Whether a new message still waits to be looked at. Its glow fades once it was on the screen a while. */
export function useGlow(fresh: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  const waits = fresh && !seen;
  useEffect(() => {
    const el = ref.current;
    if (!waits || !el || typeof IntersectionObserver === 'undefined') return;
    let timer = 0;
    const watch = new IntersectionObserver(
      ([entry]) => {
        window.clearTimeout(timer);
        if (entry?.isIntersecting)
          timer = window.setTimeout(() => {
            setSeen(true);
          }, LOOK);
      },
      { threshold: 0.3 },
    );
    watch.observe(el);
    return () => {
      window.clearTimeout(timer);
      watch.disconnect();
    };
  }, [waits]);
  return [ref, fresh ? `is-new ${seen ? 'is-seen' : ''}` : ''] as const;
}
