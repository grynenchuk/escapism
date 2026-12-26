import type { components } from '@/shared/api/schema';
import type { Excerpt } from '@/shared/content/excerpts';
import { plain } from '@/shared/lib/rich';

/** Lines to put beside the classics: a classic's, or the opening of one of our authors' works. */
export type Line = Omit<Excerpt, 'mood' | 'year'> & { year?: number; slug?: string };

/** The openings of the best works of all time; a work without words to show is left out. */
export function authorLines(top: components['schemas']['RecognisedWork'][]): Line[] {
  return top.flatMap(({ work }) => {
    const text = plain(work.excerpt || work.summary).trim();
    return text ? [{ text, author: work.author.alias, title: work.title, slug: work.slug }] : [];
  });
}
