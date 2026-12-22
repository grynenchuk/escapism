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

function open(works: object[] = []) {
  vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
    const path = new URL((input as Request).url).pathname;
    const answer = path === '/api/v1/me' ? ME : path === '/api/v1/me/works' ? works : undefined;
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

const work = (id: string, status: string, updated: string, hidden: string | null = null) => ({
  id,
  slug: id,
  format: 'post',
  status,
  title: `Текст ${id}`,
  summary: '',
  body: 'два слова',
  category_id: null,
  tags: [],
  cover_url: null,
  pinned: false,
  hidden_reason: hidden,
  created_at: updated,
  updated_at: updated,
});

describe('the top of the studio', () => {
  it('leads back to the latest draft and says who can see each text', async () => {
    open([
      work('old', 'draft', '2026-01-01T10:00:00Z'),
      work('new', 'draft', '2026-02-01T10:00:00Z'),
      work('out', 'published', '2026-03-01T10:00:00Z', 'спам'),
    ]);
    expect(await screen.findByRole('link', { name: 'Писати далі' })).toHaveAttribute(
      'href',
      '/author/works/new',
    );
    expect(screen.getAllByText('Бачиш лише ти')).toHaveLength(2);
    expect(screen.getByText('Читачі не бачать: спам')).toBeInTheDocument();
  });
});

describe('the idea of the day', () => {
  it('goes into the title whole, in one step', async () => {
    const user = userEvent.setup();
    open();
    await user.click(await screen.findByRole('button', { name: 'Взяти' }));
    const field = screen.getByRole<HTMLInputElement>('textbox', { name: 'Назва твору' });
    expect(field.value.split(' ').length).toBeGreaterThan(2);
    expect(field).toHaveClass('is-fading-in');
  });
});
