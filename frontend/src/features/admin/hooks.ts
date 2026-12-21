import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';

import { periodFrom, rangeOf } from './period';

/** A list's filters and page live in the address, so a view can be linked and returned to. */
export function useFilters() {
  const [params, setParams] = useSearchParams();
  const set = (patch: Record<string, string>) => {
    setParams(
      (before) => {
        const next = new URLSearchParams(before);
        // A changed filter starts from the first page again.
        if (!('offset' in patch)) next.delete('offset');
        for (const [name, value] of Object.entries(patch)) {
          if (value) next.set(name, value);
          else next.delete(name);
        }
        return next;
      },
      { replace: true, preventScrollReset: true },
    );
  };
  return {
    params,
    set,
    get: (name: string) => params.get(name) ?? '',
    offset: Math.max(0, Number(params.get('offset')) || 0),
  };
}

export function usePeriod() {
  const { params, set } = useFilters();
  const chosen = periodFrom(params);
  return { ...chosen, range: rangeOf(chosen.id, chosen.from, chosen.to), params, set };
}

/** Waits for typing to stop before asking the server. */
export function useSettled(value: string, delay = 300): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => {
      setSettled(value);
    }, delay);
    return () => {
      clearTimeout(timer);
    };
  }, [value, delay]);
  return settled;
}
