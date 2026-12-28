import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { expect, it, vi } from 'vitest';

import { createQueryClient } from '@/app/queryClient';
import { routes } from '@/app/routes';

const ME = {
  alias: 'Богдан',
  slug: 'bohdan',
  appearance: {},
  permissions: [],
  roles: [],
  is_public: false,
};
const CALL = {
  id: 'c1',
  author: { alias: 'Ада', slug: 'ada', appearance: {} },
  theme: 'Останній потяг',
  message: 'Хто сміливий?',
  writing_days: 3,
  stake: 0,
  created_at: '2030-01-01T10:00:00Z',
  expires_at: '2030-01-08T10:00:00Z',
  mine: false,
  can_moderate: false,
};
const EMPTY = { items: [], total: 0 };

function open(at: string, answers: Record<string, unknown>) {
  const asked: { method: string; path: string; body: string }[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const request = input instanceof Request ? input : new Request(input);
    const path = new URL(request.url).pathname.replace('/api/v1', '');
    asked.push({ method: request.method, path, body: await request.clone().text() });
    const body = answers[`${request.method} ${path}`];
    return new Response(JSON.stringify(body ?? { error: { code: 'x', message: '', fields: {} } }), {
      status: body ? 200 : 404,
      headers: { 'Content-Type': 'application/json' },
    });
  });
  const client = createQueryClient();
  client.setQueryData(['me'], ME);
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={createMemoryRouter(routes, { initialEntries: [at] })} />
    </QueryClientProvider>,
  );
  return asked;
}

it('lets anyone take up an open challenge', async () => {
  const asked = open('/duels', { 'GET /duels/calls': [CALL], 'GET /duels': EMPTY });
  await userEvent.click(
    await screen.findByRole('button', { name: 'Відповісти на виклик: Останній потяг' }),
  );
  await userEvent.type(screen.getByLabelText('Текст'), 'Потяг пішов без мене');
  await userEvent.click(screen.getByRole('button', { name: 'Надіслати відповідь' }));
  expect(asked).toContainEqual(
    expect.objectContaining({ method: 'POST', path: '/duels/calls/c1/accept' }),
  );
});

it('calls out anyone by default, and asks for a name only when somebody is meant', async () => {
  const asked = open('/duels', {
    'GET /duels/calls': [],
    'GET /duels': EMPTY,
    'POST /duels/calls': { ...CALL, mine: true },
  });
  await userEvent.click(await screen.findByRole('button', { name: 'Кинути виклик' }));
  expect(screen.queryByLabelText('Суперник')).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole('radio', { name: /Когось певного/ }));
  expect(screen.getByLabelText('Суперник')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('radio', { name: /Будь-кого/ }));

  await userEvent.type(screen.getByLabelText('Тема'), 'Сніг');
  await userEvent.type(screen.getByLabelText('Текст'), 'Сніг іде');
  await userEvent.click(screen.getByRole('button', { name: 'Кинути виклик' }));
  const sent = asked.find(({ method }) => method === 'POST');
  expect(sent?.path).toBe('/duels/calls');
  expect(JSON.parse(sent?.body ?? '')).toEqual({
    theme: 'Сніг',
    title: '',
    body: 'Сніг іде',
    message: '',
    writing_days: 3,
    stake: 0,
  });
});

it('tells people with a closed profile why nobody finds them, and opens it', async () => {
  const asked = open('/people', {
    'GET /people': [{ alias: 'Ада', slug: 'ada', following: false, appearance: {} }],
    'PATCH /me': { ...ME, is_public: true },
  });
  expect(await screen.findByText('Спершу ті, хто щойно приєднався')).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: 'Відкрити профіль' }));
  expect(asked.find(({ method }) => method === 'PATCH')?.body).toBe('{"is_public":true}');
  await vi.waitFor(() => {
    expect(screen.queryByRole('button', { name: 'Відкрити профіль' })).not.toBeInTheDocument();
  });
});
