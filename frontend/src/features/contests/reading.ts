/* How far each long poem has been read, for this visit: closing the reader must not lose the place. */

const key = (id: string) => `poem-read:${id}`;

/** A share from 0 to 1. */
export function readShare(id: string): number {
  try {
    return Number(sessionStorage.getItem(key(id))) || 0;
  } catch {
    return 0;
  }
}

export function keepShare(id: string, share: number): void {
  try {
    sessionStorage.setItem(key(id), String(share));
  } catch {
    // A browser that keeps nothing only forgets the place.
  }
}

// What does not fit on a leaf is read in the reader.
const FOLD_LINES = 14;
const FOLD_CHARS = 700;

export function isLong(body: string): boolean {
  return body.length > FOLD_CHARS || body.split('\n').length > FOLD_LINES;
}
