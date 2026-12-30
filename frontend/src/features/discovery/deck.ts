import type { components } from '@/shared/api/schema';

type Work = components['schemas']['AuthorWorkCard'];

/** What was dealt on this device. */
export interface Saved {
  seen: Record<string, true | string>;
  /** Order of texts turned past, newest last: what "Повернути" takes back. */
  order?: string[];
}

const KEY = 'escapism.tinder';

export function load(): Saved {
  try {
    return { seen: {}, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Saved>) };
  } catch {
    return { seen: {} };
  }
}

export function keep(saved: Saved) {
  localStorage.setItem(KEY, JSON.stringify(saved));
}

/** Whether the deck would deal this text: not one's own, not liked, not turned past. */
export const isDealt = (work: Work, saved: Saved, mine: string | undefined) =>
  work.author.slug !== mine && !work.liked && !(work.id in saved.seen);

/** The cards seen on the door of the deck go in with the reader and lie on top of it. */
export interface Handed {
  dealt: Work[];
}
export const handedOf = (state: unknown): Work[] => (state as Partial<Handed> | null)?.dealt ?? [];
