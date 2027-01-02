import { useEffect, useRef } from 'react';

/**
 * Turns a mark over and says what it has become. Two taps can come before the page is drawn again; each
 * still turns over what the one before it chose, not what is on screen. `of` is what the mark belongs to.
 */
export function useFlip(on: boolean, of = ''): () => boolean {
  const chosen = useRef(on);
  useEffect(() => {
    chosen.current = on;
  }, [on, of]);
  return () => {
    chosen.current = !chosen.current;
    return chosen.current;
  };
}
