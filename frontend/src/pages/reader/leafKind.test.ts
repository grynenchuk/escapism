import { expect, it } from 'vitest';

import { kindOf, type LeafWork } from './leafKind';

const work = (change: Partial<LeafWork>): LeafWork => ({
  slug: 'x',
  title: 'Х',
  format: 'post',
  category: null,
  excerpt: '',
  summary: '',
  cover_url: null,
  ...change,
});
const rubric = (id: string, parent_id: string | null = null) => ({
  id,
  slug: id,
  label: id,
  parent_id,
  work_count: 0,
});

it('knows a kind of writing by the rubric, a genre by the rubric it is in', () => {
  expect(kindOf(work({ category: rubric('drama') }))).toBe('drama');
  expect(kindOf(work({ category: rubric('poetry-haiku', 'poetry') }))).toBe('poetry');
  expect(kindOf(work({ format: 'book', category: rubric('prose') }))).toBe('book');
});

it('without a rubric looks at how the work is written', () => {
  expect(kindOf(work({ excerpt: 'Сніг лягає тихо\nна старі дахи' }))).toBe('poetry');
  expect(kindOf(work({ excerpt: 'Того вечора він довго стояв біля вікна й мовчав.' }))).toBe(
    'prose',
  );
  expect(kindOf(work({ format: 'article', category: rubric('unknown') }))).toBe('essay');
});
