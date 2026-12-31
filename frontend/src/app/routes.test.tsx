import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';

import { createQueryClient } from './queryClient';
import { HOME_TITLE } from '@/shared/seo/titles';
import { RouteError } from './RouteError';
import { routes } from './routes';

beforeEach(() => {
  // A visitor: the header asks who is signed in, and nobody is.
  const refused = { error: { code: 'not_authenticated', message: 'Увійди, щоб продовжити.' } };
  vi.spyOn(globalThis, 'fetch').mockImplementation(() =>
    Promise.resolve(
      new Response(JSON.stringify(refused), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      }),
    ),
  );
});

function open(path: string) {
  render(
    <QueryClientProvider client={createQueryClient()}>
      <RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />
    </QueryClientProvider>,
  );
}

it('opens the home page with one main heading and its own tab title', async () => {
  open('/');
  expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  await waitFor(() => {
    expect(document.title).toBe(HOME_TITLE);
  });
});

it('offers a way back from an unknown address', async () => {
  open('/nothing-here');
  expect(screen.getByRole('heading', { name: 'Цієї сторінки немає' })).toBeVisible();
  await userEvent.click(screen.getByRole('link', { name: 'На головну' }));
  expect(await screen.findByRole('heading', { name: 'Час виходити з буденності' })).toBeVisible();
});

it('lets keyboard users skip the header', async () => {
  open('/');
  await userEvent.tab();
  const skip = screen.getByRole('link', { name: 'Перейти до вмісту' });
  expect(skip).toHaveFocus();
  expect(skip).toHaveAttribute('href', `#${screen.getByRole('main').id}`);
});

it('explains a crashed page instead of leaving it blank', () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const Broken = () => {
    throw new Error('broken');
  };
  const router = createMemoryRouter([
    { path: '/', element: <Broken />, errorElement: <RouteError /> },
  ]);
  render(<RouterProvider router={router} />);
  expect(screen.getByRole('button', { name: 'Спробувати ще раз' })).toBeVisible();
});
