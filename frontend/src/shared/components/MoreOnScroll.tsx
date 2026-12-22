import './more-on-scroll.css';

import { useEffect, useRef } from 'react';

/**
 * The end of a long list: the next page arrives as it comes near. A button stays only where that cannot
 * happen (no IntersectionObserver) or did not (the page failed to load), so a failure is not retried
 * forever by the scrolling itself.
 */
export function MoreOnScroll({
  busy,
  failed = false,
  onMore,
}: {
  busy: boolean;
  failed?: boolean;
  onMore: () => unknown;
}) {
  const end = useRef<HTMLDivElement>(null);
  const more = useRef(onMore);
  useEffect(() => {
    more.current = onMore;
  });
  const watching = typeof IntersectionObserver !== 'undefined';

  // Watched afresh after every page: a list still shorter than the screen asks again.
  useEffect(() => {
    const el = end.current;
    if (!el || !watching || busy || failed) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        more.current();
      },
      // Two screens ahead, so the page is usually there before the reader is.
      { rootMargin: '1600px 0px' },
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
    };
  }, [watching, busy, failed]);

  return (
    <div className="more-on-scroll" ref={end}>
      {busy ? (
        // Said to a screen reader only: a line that comes and goes would blink.
        <p role="status" className="sr-only">
          Завантажуємо…
        </p>
      ) : failed || !watching ? (
        <button type="button" onClick={() => void more.current()}>
          {failed ? 'Не вдалося. Спробувати ще раз' : 'Показати ще'}
        </button>
      ) : null}
    </div>
  );
}
