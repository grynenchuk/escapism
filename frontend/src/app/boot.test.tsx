import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { createQueryClient } from './queryClient';
import { routes } from './routes';

const root = document.documentElement;
let answer: () => void;

beforeEach(() => {
  root.dataset['booting'] = '';
  const refused = { error: { code: 'not_authenticated', message: 'Увійди, щоб продовжити.' } };
  const held = new Promise<void>((resolve) => {
    answer = resolve;
  });
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
    await held;
    return new Response(JSON.stringify(refused), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  });
});

afterEach(() => {
  delete root.dataset['booting'];
});

function open(path: string) {
  render(
    <QueryClientProvider client={createQueryClient()}>
      <RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />
    </QueryClientProvider>,
  );
}

it('shows a visitor the page without waiting for the session', () => {
  open('/');
  expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
  expect(root).not.toHaveAttribute('data-booting');
});

it('keeps the page covered while a returning person is recognised', async () => {
  localStorage.setItem('escapism-signed-in', '1');
  open('/');
  expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
  expect(root).toHaveAttribute('data-booting');

  // The session has ended meanwhile: the visitor's page, and no waiting next time.
  answer();
  expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
  expect(root).not.toHaveAttribute('data-booting');
  await waitFor(() => {
    expect(localStorage.getItem('escapism-signed-in')).toBeNull();
  });
});
