import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { expect, it, vi } from 'vitest';

import { createQueryClient } from '@/app/queryClient';
import { routes } from '@/app/routes';

const VOTES = { people: 9, likes: 7, comments: 2, saves: 3, reposts: 0, score: 13 };
const PICK = {
  ...VOTES,
  kind: 'day',
  starts: '2026-12-23',
  work_id: 'w1',
  title: 'Листя',
  author: 'Леся',
  source: 'readers',
  reason: '',
  visible: true,
};
const NOBODY = { people: 0, likes: 0, comments: 0, saves: 0, reposts: 0, score: 0 };

const ANSWERS: Record<string, unknown> = {
  '/api/v1/me': {
    id: 'me',
    email: 'editor@example.test',
    alias: 'Редакція',
    slug: 'editor',
    is_public: true,
    bio: '',
    roles: [],
    permissions: ['work.feature', 'work.edit_any'],
    appearance: {},
  },
  '/api/v1/admin/showcase': {
    day: PICK,
    week: { ...PICK, ...NOBODY, kind: 'week', starts: '2026-12-21', work_id: null, title: '' },
    upcoming: [],
    chosen: [],
    excluded: [],
    min_people: 5,
    min_people_week: 5,
    min_likes: 15,
  },
  '/api/v1/admin/showcase/candidates': [
    {
      ...VOTES,
      work_id: 'w2',
      title: 'Сніг',
      author: 'Боян',
      published_at: '2026-12-20T10:00:00Z',
      enough: true,
    },
  ],
  '/api/v1/admin/showcase/history': { items: [], total: 0 },
};

it('shows why a work won and lets an editor put another one, with a reason', async () => {
  const asked: Request[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
    const request = input instanceof Request ? input : new Request(input);
    asked.push(request.clone());
    if (request.method === 'PUT') return Promise.resolve(new Response(null, { status: 204 }));
    const body = ANSWERS[new URL(request.url).pathname];
    return Promise.resolve(
      new Response(JSON.stringify(body ?? { error: { code: 'not_found', message: 'Немає' } }), {
        status: body ? 200 : 404,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
  });
  const router = createMemoryRouter(routes, { initialEntries: ['/admin/showcase'] });
  render(
    <QueryClientProvider client={createQueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );

  expect(await screen.findByRole('link', { name: 'Листя' })).toBeVisible();
  expect(screen.getByText(/людей: 9 · вподобань: 7/)).toBeVisible();
  expect(screen.getByText('Жоден твір не зібрав відгуків від 5 людей.')).toBeVisible();

  const person = userEvent.setup();
  const table = await screen.findByRole('region', { name: 'Кандидати' });
  await person.click(within(table).getByRole('button', { name: 'Поставити: Сніг' }));
  await person.type(within(table).getByLabelText('Причина'), 'Перший сніг');
  await person.click(within(table).getByRole('button', { name: 'Поставити' }));

  // The form closes once the server has agreed.
  expect(await within(table).findByRole('button', { name: 'Поставити: Сніг' })).toBeVisible();
  const put = asked.find((request) => request.method === 'PUT');
  expect(new URL(put?.url ?? '').pathname).toBe('/api/v1/admin/showcase/picks/day/2026-12-23');
  expect(await put?.json()).toEqual({ work_id: 'w2', reason: 'Перший сніг' });
});
