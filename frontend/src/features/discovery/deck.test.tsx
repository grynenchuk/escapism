import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';

import { DiscoverPage } from '@/pages/discover/DiscoverPage';
import { HomeHub } from '@/pages/reader/HomeHub';
import type { components } from '@/shared/api/schema';

type Work = components['schemas']['AuthorWorkCard'];

const work = (id: string, more: Partial<Work> = {}) =>
  ({
    id,
    slug: id,
    title: `Твір ${id}`,
    author: { slug: 'ada', alias: 'Ада', appearance: {} },
    category: null,
    tags: [],
    liked: false,
    minutes: 1,
    excerpt: '',
    summary: '',
    ...more,
  }) as unknown as Work;

// The deck of the server begins with another text than the door does.
const SERVER = [work('x'), work('b'), work('c')];

beforeEach(() => {
  localStorage.setItem('escapism.tinder', JSON.stringify({ seen: { a: true }, order: ['a'] }));
  vi.stubGlobal(
    'fetch',
    vi.fn((request: Request) =>
      Promise.resolve(
        new Response(
          JSON.stringify(
            new URL(request.url).pathname.endsWith('/works')
              ? { items: SERVER, total: SERVER.length }
              : new URL(request.url).pathname.endsWith('/me')
                ? null
                : new URL(request.url).pathname.endsWith('/chat/messages')
                  ? []
                  : { text: '' },
          ),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    ),
  );
});

it('deals first the text that was seen on the door of the deck', async () => {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter>
        <Routes>
          <Route
            path="/"
            element={<HomeHub works={[work('a'), work('liked', { liked: true }), work('b')]} />}
          />
          <Route path="/discover" element={<DiscoverPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  const door = screen.getByRole('link', { name: /Почати гортати/ });
  // Neither what was turned past nor what is liked already.
  expect(within(door).queryByText('Твір a')).toBeNull();
  expect(within(door).queryByText('Твір liked')).toBeNull();
  expect(within(door).getByText('Твір b')).toBeTruthy();
  door.click();
  expect(await screen.findByRole('article', { name: /Твір b/ })).toBeTruthy();
  // It stays on top when the rest of the deck arrives.
  await screen.findAllByText('Твір x');
  expect(screen.getByRole('article', { name: /Твір b/ })).toBeTruthy();
});
