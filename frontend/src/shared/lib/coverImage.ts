import type { CSSProperties } from 'react';

/** Puts a work's picture on its cover; without one the cover shows the title. */
export function coverImage(url: string | null): CSSProperties {
  return url ? { backgroundImage: `url("${url}")` } : {};
}
