import { useEffect, useRef, useState } from 'react';

/**
 * Marks every `[data-reveal]` inside the returned ref with `is-in` once it scrolls into view, so blocks
 * rise in as the reader reaches them. Without IntersectionObserver (tests, old browsers) all show at once.
 */
export function useReveal<T extends HTMLElement>(deps: unknown[] = []) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const items = [...root.querySelectorAll<HTMLElement>('[data-reveal]:not(.is-in)')];
    if (typeof IntersectionObserver === 'undefined') {
      items.forEach((item) => {
        item.classList.add('is-in');
      });
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add('is-in');
          observer.unobserve(entry.target);
        }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.08 },
    );
    items.forEach((item) => {
      observer.observe(item);
    });
    return () => {
      observer.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return ref;
}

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
  }, [values.length, every, setAt]);
  return values[at] as T;
}
