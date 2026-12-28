import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { expect, it, vi } from 'vitest';

import { createQueryClient } from '@/app/queryClient';
import { routes } from '@/app/routes';

const ME = {
  id: '6f1c',
  email: 'lesia@example.com',
  email_verified: true,
  has_password: true,
  has_google: false,
  alias: 'Леся',
  slug: 'lesia',
  is_public: true,
  bio: '',
  roles: ['reader'],
  permissions: [],
  may_publish_directly: false,
  appearance: {},
};
const person = (alias: string, slug: string) => ({ alias, slug, appearance: {} });

function post(topic: string, friends: unknown = null) {
  return {
    id: topic,
    kind: 'post',
    title: null,
    body: topic,
    status: 'published',
    created_at: '2026-12-20T00:00:00Z',
    published_at: '2026-12-20T00:00:00Z',
    edited_at: null,
    pinned: false,
    author: person('Остап', 'ostap'),
    parent_id: null,
    root_id: null,
    reply_to: null,
    community: null,
    event: null,
    work: null,
    quote: null,
    topic,
    contest: null,
    link_url: null,
    media: [],
    tags: [],
    mentions: [],
    like_count: 0,
    reactions: {},
    my_reaction: null,
    reply_count: 0,
    liked: false,
    mine: false,
    can_delete: false,
    can_pin: false,
    friends,
  };
}

it('opens on what is new, remembers the last choice and searches everywhere', async () => {
  const asked: string[] = [];
  vi.stubGlobal('IntersectionObserver', undefined);
  vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
    const url = new URL(input instanceof Request ? input.url : String(input), 'http://localhost');
    const json = (body: unknown, status = 200) =>
      Promise.resolve(
        new Response(JSON.stringify(body), {
          status,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    if (url.pathname === '/api/v1/me') return json(ME);
    if (url.pathname !== '/api/v1/discussions')
      return json({ error: { code: 'not_found', message: 'Немає', fields: {} } }, 404);
    const view = url.searchParams.get('view') ?? '';
    const about = url.searchParams.get('about') ?? 'all';
    const q = url.searchParams.get('q');
    asked.push(q ? `search ${q}` : `${view}:${about}`);
    const friends = {
      people: [
        { author: person('Іван', 'ivan'), action: 'replied' },
        { author: person('Марта', 'marta'), action: 'liked' },
      ],
      count: 4,
    };
    return json({
      items: [post(q ? `знайдено ${q}` : `${view} ${about}`, view === 'friends' ? friends : null)],
      next: null,
    });
  });
  const router = createMemoryRouter(routes, { initialEntries: ['/discussions'] });
  render(
    <QueryClientProvider client={createQueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  const user = userEvent.setup();

  expect(await screen.findByText('new all')).toBeInTheDocument();
  expect(asked).toEqual(['new:all']);
  await user.click(screen.getByRole('button', { name: 'Друзі' }));
  expect(await screen.findByText('friends all')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Іван' })).toHaveAttribute('href', '/authors/ivan');
  expect(screen.getByRole('link', { name: 'Марта' })).toBeInTheDocument();
  expect(screen.getByText('і ще 2')).toBeInTheDocument();
  expect(JSON.parse(localStorage.getItem('discussions-view') ?? '')).toBe('friends');

  await user.click(screen.getByRole('button', { name: 'Популярне' }));
  expect(await screen.findByText('trending all')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Теми' }));
  expect(await screen.findByText('trending topics')).toBeInTheDocument();
  await waitFor(() => {
    expect(router.state.location.search).toBe('?view=trending&kind=topics');
  });
  expect(screen.getByRole('button', { name: 'Популярне' })).toHaveAttribute('aria-pressed', 'true');
  // One request a choice, though pointing at a tab already asks for it.
  expect(asked).toEqual(['new:all', 'friends:all', 'trending:all', 'trending:topics']);

  await user.type(screen.getByRole('searchbox', { name: 'Пошук в обговореннях' }), 'сонет');
  expect(await screen.findByText('знайдено сонет')).toBeInTheDocument();
  expect(asked.at(-1)).toBe('search сонет');
  expect(screen.queryByRole('button', { name: 'Популярне' })).not.toBeInTheDocument();
  localStorage.removeItem('discussions-view');
});
