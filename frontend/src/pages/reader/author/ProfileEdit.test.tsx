import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';

import { createQueryClient } from '@/app/queryClient';

import { AuthorPage } from './AuthorPage';

const ME = {
  slug: 'ada',
  alias: 'Ада',
  bio: 'Пишу вночі',
  social_url: '',
  appearance: {},
  permissions: [],
};
const PAGE = {
  ...ME,
  online: false,
  followers: 0,
  following: false,
  following_count: 0,
  post_count: 0,
  repost_count: 0,
  categories: [],
  works: { items: [], total: 0 },
};

afterEach(() => {
  vi.restoreAllMocks();
});

function Address() {
  return <output data-testid="address">{useLocation().pathname}</output>;
}

function open() {
  const sent: { method: string; path: string; body: string; type: string | null }[] = [];
  let me = { ...ME };
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const request = input as Request;
    const path = new URL(request.url).pathname;
    if (request.method !== 'GET') {
      const body = await request.text();
      sent.push({ method: request.method, path, body, type: request.headers.get('content-type') });
      if (path === '/api/v1/me') me = { ...me, ...(JSON.parse(body) as object) };
      if (path === '/api/v1/me/photo') me = { ...me, appearance: { photo: 'new' } };
      return Response.json(me);
    }
    if (path === '/api/v1/me') return Response.json(me);
    if (path === `/api/v1/authors/${me.slug}`) return Response.json({ ...PAGE, ...me });
    if (path === '/api/v1/stories') return Response.json([]);
    return Response.json(
      { error: { code: 'not_found', message: 'Немає', fields: {} } },
      { status: 404 },
    );
  });
  render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter initialEntries={['/authors/ada']}>
        <Address />
        <Routes>
          <Route path="/authors/:slug" element={<AuthorPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return sent;
}

it('turns the words of one’s own page into fields and saves them there', async () => {
  const user = userEvent.setup();
  const sent = open();
  await user.click(await screen.findByRole('button', { name: 'Редагувати профіль' }));
  const alias = screen.getByRole('textbox', { name: 'Псевдонім' });
  expect(alias).toHaveValue('Ада');
  await user.clear(alias);
  await user.type(alias, 'Ада Нічна');
  const slug = screen.getByRole('textbox', { name: 'Адреса сторінки' });
  await user.clear(slug);
  await user.type(slug, 'ada-nichna');
  await user.click(screen.getByRole('button', { name: 'Зберегти' }));

  expect(await screen.findByRole('heading', { name: 'Ада Нічна', level: 1 })).toBeInTheDocument();
  expect(screen.getByTestId('address')).toHaveTextContent('/authors/ada-nichna');
  expect(screen.queryByRole('textbox', { name: 'Псевдонім' })).toBeNull();
  expect(sent.map(({ body }) => JSON.parse(body) as unknown)).toEqual([
    { alias: 'Ада Нічна', slug: 'ada-nichna', bio: 'Пишу вночі', social_url: '' },
  ]);
});

it('leaves everything as it was when the change is called off', async () => {
  const user = userEvent.setup();
  const sent = open();
  await user.click(await screen.findByRole('button', { name: 'Редагувати профіль' }));
  await user.type(screen.getByRole('textbox', { name: 'Про себе' }), ' і вранці');
  await user.click(screen.getByRole('button', { name: 'Скасувати' }));
  expect(screen.getByText('Пишу вночі')).toBeInTheDocument();
  expect(sent).toEqual([]);
});

it('changes the photo by the portrait itself', async () => {
  const user = userEvent.setup();
  const sent = open();
  expect(await screen.findByRole('button', { name: 'Додати фото' })).toBeInTheDocument();
  await user.upload(
    screen.getByLabelText('Фото профілю'),
    new File(['png'], 'a.png', { type: 'image/png' }),
  );
  await waitFor(() => {
    expect(document.querySelector('.ap-avatar img')).toHaveAttribute(
      'src',
      '/api/v1/media/new/thumb',
    );
  });
  expect(sent).toMatchObject([{ method: 'PUT', path: '/api/v1/me/photo', type: 'image/png' }]);
});
