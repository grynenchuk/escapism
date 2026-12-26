import { describe, expect, it } from 'vitest';

import { authorLines } from './lines';

const work = (title: string, excerpt: string) => ({
  likes: 1,
  chosen: false,
  work: { slug: title, title, excerpt, summary: '', author: { alias: 'Ліна' } },
});

describe('openings of the best works', () => {
  it('shows the words without their marks and leaves out an empty work', () => {
    const lines = authorLines([work('Вірш', '**Тихо** надворі'), work('Фото', '')] as never);
    expect(lines).toEqual([{ text: 'Тихо надворі', author: 'Ліна', title: 'Вірш', slug: 'Вірш' }]);
  });
});
