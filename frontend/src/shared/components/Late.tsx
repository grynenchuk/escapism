import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';

/** Whether the browser keeps the view still when something appears above it. */
const keepsView = () =>
  typeof CSS !== 'undefined' &&
  typeof CSS.supports === 'function' &&
  CSS.supports('overflow-anchor', 'auto');

/**
 * Whether extras may be shown at `place` without moving what is being read: at once when they are ready
 * together with the page, otherwise only when the place is out of sight. A page neither waits for its
 * extras nor jumps because of them. Once shown they stay: an extra that failed asks again when it appears,
 * and must not be taken away for that, or it would come and ask without end.
 */
export function useLate(
  ready: boolean,
  place: RefObject<Element | null>,
  /** False while the page itself is still loading: the choice is made when it appears. */
  here = true,
): boolean {
  const [shown, setShown] = useState<boolean | null>(null);
  if (!here && shown !== null) setShown(null);
  if (here && shown === null) setShown(ready);
  // No way to tell what is in sight: better late than never.
  if (ready && shown === false && typeof IntersectionObserver !== 'function') setShown(true);
  useEffect(() => {
    const element = place.current;
    if (!element || !ready || shown !== false || typeof IntersectionObserver !== 'function') return;
    const watch = new IntersectionObserver((entries) => {
      const last = entries.at(-1);
      if (!last || last.isIntersecting) return;
      if (last.boundingClientRect.top > 0 || keepsView()) setShown(true);
    });
    watch.observe(element);
    return () => {
      watch.disconnect();
    };
  }, [ready, shown, place]);
  return shown === true;
}

/** A place for extras in a column of the page; see `useLate`. */
export function Late({
  ready,
  className,
  children,
}: {
  ready: boolean;
  className?: string;
  children: ReactNode;
}) {
  const place = useRef<HTMLDivElement>(null);
  const shown = useLate(ready, place);
  return (
    <div ref={place} className={className}>
      {shown ? children : null}
    </div>
  );
}
