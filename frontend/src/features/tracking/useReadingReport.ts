import { useEffect } from 'react';

import { api } from '@/shared/api/client';

import { mayReport } from './privacy';

// A shorter stay says nothing about reading.
const LEAST_SECONDS = 5;

/**
 * Reports how far the text of a work was read and for how long it was on screen, when the reader leaves it or
 * hides the tab. `selector` finds the text; `ready` says that it is on the page.
 */
export function useReadingReport(slug: string, selector: string, ready: boolean) {
  useEffect(() => {
    if (!ready || !mayReport()) return;
    const text = document.querySelector<HTMLElement>(selector);
    if (!text) return;
    let depth = 0;
    let shownSince: number | null = document.visibilityState === 'hidden' ? null : Date.now();
    let waiting = 0;
    let reported = false;

    const look = () => {
      const box = text.getBoundingClientRect();
      if (box.height <= 0) return;
      const seen = Math.round(((window.innerHeight - box.top) / box.height) * 100);
      depth = Math.max(depth, Math.min(100, Math.max(0, seen)));
    };
    const send = () => {
      if (shownSince !== null) waiting += (Date.now() - shownSince) / 1000;
      shownSince = null;
      const seconds = Math.min(1800, Math.round(waiting));
      if (seconds < (reported ? 1 : LEAST_SECONDS)) return;
      reported = true;
      waiting = 0;
      void api
        .POST('/api/v1/works/{slug}/reading', {
          params: { path: { slug } },
          body: { depth, seconds },
          keepalive: true,
        })
        .catch(() => undefined);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') send();
      else shownSince ??= Date.now();
    };

    look();
    window.addEventListener('scroll', look, { passive: true });
    window.addEventListener('pagehide', send);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('scroll', look);
      window.removeEventListener('pagehide', send);
      document.removeEventListener('visibilitychange', onVisibility);
      send();
    };
  }, [slug, selector, ready]);
}
