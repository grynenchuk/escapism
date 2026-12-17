import { useEffect, useState } from 'react';

/** Cycles through words on a timer; the caller keys the element on the word to replay its animation. */
export function useCycle<T>(values: T[], every = 2600): T {
  const [at, setAt] = useState(0);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const id = window.setInterval(() => {
      setAt((value) => (value + 1) % values.length);
    }, every);
    return () => {
      window.clearInterval(id);
    };
  }, [values.length, every]);
  return values[at] as T;
}
