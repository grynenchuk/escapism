import { useEffect, useState } from 'react';
import type { RouterProviderProps } from 'react-router';

import { useMe } from '@/features/auth/session';
import { api } from '@/shared/api/client';

import { mayReport } from './privacy';

/** Reports which page is open. The server keeps only its section and, of the referrer, only the host. */
export function VisitTracker({ router }: { router: RouterProviderProps['router'] }) {
  // How the person arrived, read once: later pages of the same visit came from the same place.
  const [arrival] = useState(() => ({
    referrer: document.referrer.slice(0, 2000),
    utm_source: (new URLSearchParams(window.location.search).get('utm_source') ?? '').slice(0, 80),
  }));
  // Until the session is known, a returning member would be counted as a guest.
  const known = useMe().data !== undefined;

  useEffect(() => {
    if (!known || !mayReport()) return;
    let last = '';
    const report = (path: string) => {
      if (path === last) return;
      last = path;
      // Statistics never get in the way of the page.
      void api
        .POST('/api/v1/visits', { body: { path: path.slice(0, 300), ...arrival } })
        .catch(() => undefined);
    };
    report(router.state.location.pathname);
    return router.subscribe((state) => {
      if (state.navigation.state === 'idle') report(state.location.pathname);
    });
  }, [router, known, arrival]);

  return null;
}
