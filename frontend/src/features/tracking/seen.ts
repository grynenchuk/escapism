import { useCallback } from 'react';

import { api } from '@/shared/api/client';

import { mayReport } from './privacy';

/** How long a card stays on the screen before its work counts as seen. */
const LOOK = 1000;
/** Works seen one after another go to the server together. */
const GATHER = 5000;
/** The most the server takes at once. */
const MOST = 20;

// For the whole visit: a card that comes back to the screen says nothing new.
const reported = new Set<string>();
let waiting: string[] = [];
let timer: number | undefined;
let listening = false;

function send() {
  window.clearTimeout(timer);
  timer = undefined;
  const works = waiting;
  waiting = [];
  if (!works.length) return;
  // Statistics never get in the way of the page. Kept alive, it leaves even as the page closes.
  void api.POST('/api/v1/views', { body: { works }, keepalive: true }).catch(() => undefined);
}

function report(id: string) {
  if (reported.has(id)) return;
  reported.add(id);
  waiting.push(id);
  if (!listening) {
    listening = true;
    window.addEventListener('pagehide', send);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') send();
    });
  }
  if (waiting.length >= MOST) send();
  else timer ??= window.setTimeout(send, GATHER);
}

/** Half of the card is on the screen or, of a card taller than the screen, half of the screen is the card. */
const inSight = ({ isIntersecting, intersectionRatio, intersectionRect, rootBounds }: Entry) =>
  isIntersecting &&
  (intersectionRatio >= 0.5 ||
    (rootBounds !== null && intersectionRect.height >= rootBounds.height / 2));
type Entry = Pick<
  IntersectionObserverEntry,
  'isIntersecting' | 'intersectionRatio' | 'intersectionRect' | 'rootBounds'
>;

/** Waits until the card was looked at; the answer stops waiting. */
function watch(card: HTMLElement, id: string) {
  let look: number | undefined;
  let near = false;
  const stop = () => {
    window.clearTimeout(look);
    observer.disconnect();
    document.removeEventListener('visibilitychange', weigh);
  };
  const weigh = () => {
    if (!near || document.visibilityState === 'hidden') {
      window.clearTimeout(look);
      look = undefined;
    } else
      look ??= window.setTimeout(() => {
        stop();
        report(id);
      }, LOOK);
  };
  const observer = new IntersectionObserver(
    (entries) => {
      const last = entries.at(-1);
      if (!last) return;
      near = inSight(last);
      weigh();
    },
    { threshold: [0, 0.1, 0.2, 0.3, 0.4, 0.5] },
  );
  observer.observe(card);
  document.addEventListener('visibilitychange', weigh);
  return stop;
}

/**
 * The ref of a card that shows the text of a work: once the card was really seen, the server counts a view.
 * Not for small covers, which show no text. `ready` says that the text is on the card.
 */
export function useSeen(id: string | undefined, ready = true) {
  return useCallback(
    (card: HTMLElement | null) => {
      if (!card || !id || !ready || reported.has(id)) return;
      if (typeof IntersectionObserver === 'undefined' || !mayReport()) return;
      return watch(card, id);
    },
    [id, ready],
  );
}
