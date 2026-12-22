import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { StrictMode } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { createQueryClient } from '@/app/queryClient';
import { routes } from '@/app/routes';

const ME = {
  id: 'u1',
  alias: 'Ліна',
  slug: 'lina',
  permissions: ['work.create'],
  roles: [],
  appearance: {},
};

describe('leaving the notebook with unsaved words', () => {
  it('asks once in a window of its own, and leaves only on a yes', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
      const request = input instanceof Request ? input : new Request(input);
      const path = new URL(request.url).pathname;
      const body = path === '/api/v1/me' ? ME : path === '/api/v1/me/notes' ? [] : null;
      return Promise.resolve(
        new Response(JSON.stringify(body ?? { error: { code: 'not_found', message: '' } }), {
          status: body ? 200 : 404,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    });
    const router = createMemoryRouter(routes, { initialEntries: ['/author/notes'] });
    // StrictMode runs effects twice, which must not put the question up twice.
    render(
      <StrictMode>
        <QueryClientProvider client={createQueryClient()}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </StrictMode>,
    );
    const user = userEvent.setup();
    await user.type(await screen.findByRole('textbox', { name: 'Заголовок' }), 'Проба');
    const back = screen.getByRole('link', { name: 'До майстерні' });

    await user.click(back);
    const question = await screen.findByRole('alertdialog', {
      name: 'Продовжити без збереження?',
    });
    await user.click(within(question).getByRole('button', { name: 'Скасувати' }));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(router.state.location.pathname).toBe('/author/notes');

    await user.click(back);
    await user.click(await screen.findByRole('button', { name: 'Продовжити' }));
    await vi.waitFor(() => {
      expect(router.state.location.pathname).toBe('/author');
    });
    // The page is loaded on first use, which on a cold start takes a while.
  }, 20_000);
});
