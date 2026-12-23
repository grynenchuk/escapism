import type { CSSProperties } from 'react';

import type { components } from '@/shared/api/schema';
import { rubricOf } from '@/shared/lib/rubrics';
import { searchTerm } from '@/shared/lib/search';

/*
 * How the works a reader saved become volumes in the bookcase: a shelf for each rubric, a volume for
 * each work, thicker the longer it is.
 */

export type Work = components['schemas']['AuthorWorkCard'];
type Category = components['schemas']['CategoryOut'];

export interface Shelf {
  id: string;
  label: string;
  works: Work[];
}

/** Shelves in the order of the rubrics; on each, the works in the order given. */
export function arrange(works: Work[], categories: Category[]): Shelf[] {
  const shelves = new Map<string, Shelf>();
  for (const { id, label, parent_id } of categories)
    if (!parent_id) shelves.set(id, { id, label, works: [] });
  const other: Shelf = { id: 'other', label: 'Інше', works: [] };
  for (const work of works)
    (shelves.get(rubricOf(categories, work.category?.id ?? '')) ?? other).works.push(work);
  return [...shelves.values(), other].filter((shelf) => shelf.works.length);
}

/** The shelves with only the volumes that have the words in the title or the author's name. */
export function search(shelves: Shelf[], words: string): Shelf[] {
  const term = searchTerm(words).toLocaleLowerCase('uk');
  if (!term) return shelves;
  const has = (text: string) => text.toLocaleLowerCase('uk').includes(term);
  return shelves
    .map((shelf) => ({
      ...shelf,
      works: shelf.works.filter(({ title, author }) => has(title) || has(author.alias)),
    }))
    .filter((shelf) => shelf.works.length);
}

/** The short shelves that can stand two in a row. An odd one keeps the whole width. */
export function pairs(shelves: Shelf[]): Set<string> {
  const short = shelves.filter((shelf) => shelf.works.length <= 18).map((shelf) => shelf.id);
  return new Set(short.slice(0, short.length - (short.length % 2)));
}

/** Cloth and foil: the two colours of a binding. */
const BINDINGS = [
  ['#6b2230', '#ecc987'],
  ['#23423a', '#e3cd93'],
  ['#22304f', '#dfc58a'],
  ['#8a4a24', '#f8e2b4'],
  ['#4a2a45', '#e6c3a0'],
  ['#1f4a52', '#ecd9a8'],
  ['#e4d6b8', '#5a2a22'],
  ['#3b2a20', '#d9b36c'],
  ['#8f3a2c', '#fbe3bd'],
  ['#5b6440', '#f6ecc6'],
  ['#c7a868', '#3c2415'],
  ['#26262b', '#d8b878'],
  ['#75505a', '#fbe6cf'],
  ['#cfd3c4', '#2b4238'],
] as const;

const STYLES = ['bands', 'patch', 'plain', 'jacket'] as const;

export interface Look {
  cloth: string;
  foil: string;
  style: (typeof STYLES)[number];
  /** Share of the shelf's height, 0…1. */
  height: number;
  /** In rem. */
  width: number;
}

/** A volume looks the same on every visit: everything about it follows from its address. */
export function look({ slug, word_count }: Pick<Work, 'slug' | 'word_count'>): Look {
  let seed = 2166136261;
  for (const char of slug) seed = Math.imul(seed ^ char.charCodeAt(0), 16777619) >>> 0;
  // The last bits of neighbouring names are alike; mixing sets them apart.
  seed = Math.imul(seed ^ (seed >>> 15), 2246822519) >>> 0;
  const [cloth, foil] = BINDINGS[seed % BINDINGS.length] ?? BINDINGS[0];
  return {
    cloth,
    foil,
    style: STYLES[(seed >>> 8) % STYLES.length] ?? 'plain',
    height: 0.78 + ((seed >>> 12) % 9) * 0.0225,
    width:
      Math.round((2.5 + Math.min(Math.sqrt(Math.max(word_count, 0)) * 0.026, 2.3)) * 100) / 100,
  };
}

/** The class and the variables a spine in shelf.css is drawn from. */
export function dress(work: Work) {
  const { cloth, foil, style, height, width } = look(work);
  return {
    className: `bc-spine is-${style}`,
    style: {
      '--cloth': cloth,
      '--foil': foil,
      '--tall': height,
      '--thick': `${String(width)}rem`,
      '--letters': Math.max(work.title.length, 6),
    } as CSSProperties,
  };
}

/** Posts are named after their first line; repeating it above the text would say it twice. */
export function startsWithTitle(body: string, title: string): boolean {
  const letters = (text: string) => text.toLocaleLowerCase('uk').replace(/[^\p{L}\p{N}]/gu, '');
  const name = letters(title);
  return name === '' || letters(body.slice(0, title.length * 2 + 80)).startsWith(name);
}

/** The volume where it stands in the case. */
export function spineOf(slug: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-volume="${CSS.escape(slug)}"]`);
}
