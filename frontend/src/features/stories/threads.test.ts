import { expect, it } from 'vitest';

import { type StoryComment, threadsOf } from './threads';

const said = (id: string, slug: string, body: string, minute: number) =>
  ({
    id,
    body,
    created_at: `2026-12-29T10:0${String(minute)}:00Z`,
    author: { slug, alias: slug.toUpperCase() },
    can_delete: false,
  }) as unknown as StoryComment;

it('puts an answer under the person it names, and an answer to the answer beside it', () => {
  const threads = threadsOf([
    said('3', 'dar', '@helen Чекаю ще', 3),
    said('1', 'dar', 'Красиво)', 1),
    said('2', 'helen', '@dar Дякую', 2),
    said('4', 'ira', 'І мені', 4),
  ]);
  expect(threads.map(({ first }) => first.id)).toEqual(['1', '4']);
  expect(threads[0]?.replies.map(({ to, body }) => [to, body])).toEqual([
    ['DAR', 'Дякую'],
    ['HELEN', 'Чекаю ще'],
  ]);
});

it('leaves a mention of someone who has not written here as it is', () => {
  const [thread] = threadsOf([said('1', 'dar', '@nobody глянь', 1)]);
  expect(thread?.first.body).toBe('@nobody глянь');
});
