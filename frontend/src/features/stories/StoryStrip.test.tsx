import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';

import { StoryStrip } from './StoryStrip';

const STORY = {
  id: 's1',
  author: { alias: 'Ліна', slug: 'lina', appearance: {} },
  community: null,
  work: null,
  media: null,
  link: null,
  caption: 'Ранок',
  texts: [],
  background: 'plum',
  can_edit: false,
  can_delete: false,
  seen: true,
  likes: 0,
  liked: false,
  comments: 0,
  views: null,
};

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = vi.fn();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

function open(path: string) {
  vi.stubGlobal(
    'fetch',
    vi.fn((request: Request) => {
      const { pathname } = new URL(request.url);
      const body =
        pathname === '/api/v1/stories' ? [STORY] : pathname === '/api/v1/me' ? { slug: 'me' } : [];
      return Promise.resolve(Response.json(body));
    }),
  );
  const router = createMemoryRouter([{ path: '/reader', element: <StoryStrip /> }], {
    initialEntries: [path],
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}
const comments = () => screen.findByRole('button', { name: /^Коментарі: /, hidden: true });

it('opens the story a notification leads to, with its comments, and leaves the address on closing', async () => {
  const router = open('/reader?story=s1&talk=1');
  expect(await comments()).toHaveAttribute('aria-pressed', 'true');
  await userEvent.click(screen.getByRole('button', { name: 'Закрити', hidden: true }));
  await waitFor(() => {
    expect(router.state.location.search).toBe('');
  });
  expect(document.querySelector('dialog')).toBeNull();
});

it('opens it without the comments for a like, and says when the story is gone', async () => {
  open('/reader?story=s1');
  expect(await comments()).toHaveAttribute('aria-pressed', 'false');
  open('/reader?story=gone');
  expect(await screen.findByText('Цієї історії вже немає.')).toBeInTheDocument();
});
