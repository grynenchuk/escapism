import { useEffect } from 'react';

import { api } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';

import { mayReport } from './privacy';

type Scope = components['schemas']['Search']['scope'];

// Long enough for a person to have finished typing.
const SETTLE = 2000;

/** Reports what was searched for once the typing stops. `found` is undefined while that is not known. */
export function useSearchReport(scope: Scope, query: string, found: boolean | undefined) {
  useEffect(() => {
    const text = query.trim();
    if (found === undefined || text.length < 2 || !mayReport()) return;
    const timer = window.setTimeout(() => {
      void api
        .POST('/api/v1/searches', { body: { scope, query: text.slice(0, 200), found } })
        .catch(() => undefined);
    }, SETTLE);
    return () => {
      window.clearTimeout(timer);
    };
  }, [scope, query, found]);
}
