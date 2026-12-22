import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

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

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function open(path: string, answers: Record<string, unknown>) {
  const asked: Request[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
    const request = input instanceof Request ? input : new Request(input);
    asked.push(request.clone());
    const answer = answers[new URL(request.url).pathname];
    return Promise.resolve(
      answer === undefined
        ? json(404, { error: { code: 'not_found', message: 'Немає', fields: {} } })
        : json(200, answer),
    );
  });
  render(
    <QueryClientProvider client={createQueryClient()}>
      <RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />
    </QueryClientProvider>,
  );
  return asked;
}

describe('the workshop tools', () => {
  it('draws the plot map as a tree and adds a chapter under a part', async () => {
    const part = {
      id: 'p1',
      parent_id: null,
      kind: 'part',
      title: 'Весна',
      summary: '',
      position: 0,
    };
    const asked = open('/author/plot', {
      '/api/v1/me': ME,
      '/api/v1/me/works': [{ id: 'b1', format: 'book', title: 'Сад' }],
      '/api/v1/me/works/b1/outline': [part],
      '/api/v1/manage/works/b1/outline': part,
    });
    const user = userEvent.setup();

    const node = await screen.findByRole('article', { name: 'Весна' });
    await user.click(screen.getByRole('button', { name: 'Глава у «Весна»' }));
    expect(node).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: 'Назва' }), 'Перша');
    await user.click(screen.getByRole('button', { name: 'Додати до плану' }));

    const sent = asked.find((request) => request.method === 'POST');
    await expect(sent?.json()).resolves.toMatchObject({ kind: 'chapter', title: 'Перша' });
  });

  it('keeps a new note in the notebook', async () => {
    const note = {
      id: 'n1',
      title: 'Ідея',
      body: '',
      folder: '',
      pinned: false,
      updated_at: '2030-01-01T10:00:00Z',
    };
    const asked = open('/author/notes', {
      '/api/v1/me': ME,
      '/api/v1/me/notes': [],
      '/api/v1/manage/notes': note,
    });
    const user = userEvent.setup();

    await user.type(await screen.findByRole('textbox', { name: 'Заголовок' }), 'Ідея');
    await user.click(screen.getByRole('button', { name: 'Зберегти' }));

    const sent = asked.find((request) => request.method === 'POST');
    await expect(sent?.json()).resolves.toMatchObject({ title: 'Ідея', pinned: false });
  });
});
