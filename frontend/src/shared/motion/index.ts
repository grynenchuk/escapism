import { useEffect, useRef, useState } from 'react';

export { useCycle } from './useCycle';
export { useRevealRoot } from './useReveal';

/**
 * Whether movement should be kept to a minimum. Also true where the browser cannot tell (tests, very old
 * browsers): then everything is simply shown at once.
 */
export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(prefersReducedMotion);

  useEffect(() => {
    const query = queryReducedMotion();
    if (!query) return;
    const update = () => {
      setReduced(query.matches);
    };
    query.addEventListener('change', update);
    return () => {
      query.removeEventListener('change', update);
    };
  }, []);

  return reduced;
}

/** The same outside a component. */
export function prefersReducedMotion(): boolean {
  return queryReducedMotion()?.matches ?? true;
}

function queryReducedMotion(): MediaQueryList | null {
  return typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;
}

/**
 * Marks an element once it scrolls into view, so CSS can bring it in. Without IntersectionObserver the
 * element is shown straight away.
 */
export function useInView<T extends Element>() {
  const ref = useRef<T>(null);
  const [shown, setShown] = useState(() => typeof IntersectionObserver !== 'function');

  useEffect(() => {
    const element = ref.current;
    if (!element || shown) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShown(true);
          observer.disconnect();
        }
      },
      { rootMargin: '0px 0px -12% 0px' },
    );
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [shown]);

  return { ref, shown };
}
