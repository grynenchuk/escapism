import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createQueryClient } from '@/app/queryClient';
import { routes } from '@/app/routes';

const ME = {
  id: 'u1',
  email: 'lina@example.com',
  alias: 'Ліна',
  slug: 'lina',
  is_public: true,
  permissions: ['work.create'],
  roles: [],
  appearance: {},
};

function open() {
  vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
    const path = new URL((input as Request).url).pathname;
    const answer = path === '/api/v1/me' ? ME : path === '/api/v1/me/works' ? [] : undefined;
    return Promise.resolve(
      new Response(JSON.stringify(answer ?? { error: { code: 'not_found', fields: {} } }), {
        status: answer ? 200 : 404,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
  });
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/author'] })} />
    </QueryClientProvider>,
  );
}

describe('the daily goal', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('takes a number typed by hand and remembers it', async () => {
    const user = userEvent.setup();
    const page = open();
    const field = await screen.findByRole('spinbutton', { name: 'Моя норма, слів' });
    await user.clear(field);
    await user.type(field, '750');
    expect(screen.getByText('0 / 750 слів')).toBeInTheDocument();

    page.unmount();
    open();
    expect(await screen.findByRole('spinbutton', { name: 'Моя норма, слів' })).toHaveValue(750);
  });

  it('keeps the last good number when the field is left empty or wrong', async () => {
    const user = userEvent.setup();
    open();
    const field = await screen.findByRole('spinbutton', { name: 'Моя норма, слів' });
    await user.clear(field);
    await user.type(field, '0');
    await user.tab();
    expect(field).toHaveValue(300);
    await user.click(screen.getByRole('button', { name: '1000' }));
    expect(field).toHaveValue(1000);
    await user.clear(field);
    await user.tab();
    expect(field).toHaveValue(1000);
  });
});
