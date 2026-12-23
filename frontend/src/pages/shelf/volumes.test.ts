import { describe, expect, it } from 'vitest';

import { arrange, look, pairs, search, startsWithTitle } from './volumes';

type Works = Parameters<typeof arrange>[0];
type Categories = Parameters<typeof arrange>[1];

const categories = [
  { id: 'poetry', label: 'Поезія', parent_id: null },
  { id: 'poetry-love', label: 'Поезія про кохання', parent_id: 'poetry' },
  { id: 'prose', label: 'Проза', parent_id: null },
  { id: 'drama', label: 'Драматургія', parent_id: null },
] as unknown as Categories;

const work = (slug: string, author: string, category: string | null) => ({
  slug,
  title: `Вірш ${slug}`,
  author: { alias: author },
  category: category ? { id: category } : null,
});

const works = [
  work('a', 'Яна', 'prose'),
  work('b', 'Євген', 'poetry-love'),
  work('c', 'Яна', 'poetry'),
  work('d', 'Яна', null),
] as unknown as Works;

describe('volumes', () => {
  const shelves = arrange(works, categories);
  const slugs = (found: typeof shelves) =>
    found.map((shelf) => shelf.works.map(({ slug }) => slug));

  it('puts a genre on the shelf of its rubric and leaves empty shelves out', () => {
    expect(shelves.map((shelf) => shelf.id)).toEqual(['poetry', 'prose', 'other']);
    expect(slugs(shelves)).toEqual([['b', 'c'], ['a'], ['d']]);
  });

  it('finds a volume by its author or its title', () => {
    expect(slugs(search(shelves, ' ЄВГЕН '))).toEqual([['b']]);
    expect(slugs(search(shelves, 'вірш a'))).toEqual([['a']]);
    expect(search(shelves, 'немає')).toEqual([]);
  });

  it('stands short shelves in pairs and leaves an odd one alone', () => {
    expect([...pairs(shelves)]).toEqual(['poetry', 'prose']);
    expect(pairs(shelves.slice(0, 1)).size).toBe(0);
  });

  it('makes a thicker volume of a longer work, the same on every visit', () => {
    const short = { slug: 'a', word_count: 60 };
    expect(look({ slug: 'a', word_count: 9000 }).width).toBeGreaterThan(look(short).width);
    expect(look(short)).toEqual(look(short));
  });

  it('knows a poem that opens with its own title', () => {
    const body = '***\n**Та скільки** людині треба?\nОбійми';
    expect(startsWithTitle(body, 'Та скільки людині треба?')).toBe(true);
    expect(startsWithTitle('Інший рядок', 'Назва')).toBe(false);
  });
});
