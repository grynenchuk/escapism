import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { createQueryClient } from '@/app/queryClient';
import { routes } from '@/app/routes';

const ME = {
  id: '6f1c',
  email: 'lesia@example.com',
  email_verified: true,
  has_password: true,
  has_google: false,
  alias: 'Леся',
  slug: 'lesia',
  is_public: true,
  bio: '',
  roles: ['reader'],
  permissions: [],
  may_publish_directly: false,
  appearance: {},
};

const MARTA = { alias: 'Марта', slug: 'marta', appearance: {} };

const NOTE = {
  id: 'n1',
  kind: 'team_invite',
  actor: MARTA,
  actors: [MARTA],
  count: 1,
  group_key: 'g1',
  created_at: '2026-12-20T10:00:00Z',
  read: false,
  post_id: null,
  snippet: null,
  work_slug: null,
  work_title: null,
  target: { type: 'event', id: 'e1', slug: 'winter', title: 'Зимові читання' },
};

function json(status: number, body: unknown): Response {
  return new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function server(answers: Record<string, () => Response>) {
  const asked: Request[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
    const request = input instanceof Request ? input : new Request(input);
    asked.push(request.clone());
    const key = `${request.method} ${new URL(request.url).pathname}`;
    const answer = answers[key] ?? (key === 'GET /api/v1/me' ? () => json(200, ME) : undefined);
    return Promise.resolve(
      answer ? answer() : json(404, { error: { code: 'not_found', message: 'Не знайдено.' } }),
    );
  });
  return (key: string) =>
    asked.find((request) => `${request.method} ${new URL(request.url).pathname}` === key);
}

function open(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const client = createQueryClient();
  client.setQueryData(['me'], ME);
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

describe('notifications', () => {
  it('shows a gathered entry with its people and marks it read on opening', async () => {
    const called = server({
      'GET /api/v1/notifications': () =>
        json(200, [
          NOTE,
          {
            ...NOTE,
            id: 'n2',
            kind: 'like',
            count: 3,
            actors: [MARTA],
            post_id: 'p1',
            target: { type: 'post', id: 'p1', slug: null, title: null },
          },
        ]),
      'GET /api/v1/me/counts': () => json(200, { notifications: 2, messages: 0 }),
      'POST /api/v1/notifications/read': () => json(204, null),
    });
    open('/notifications');
    const user = userEvent.setup();

    const invite = await screen.findByRole('link', { name: /в команду події «Зимові читання»/ });
    expect(invite).toHaveAttribute('href', '/events/winter');
    expect(
      screen.getByRole('link', { name: /та ще 2 людини реагують на твій допис/ }),
    ).toHaveAttribute('href', '/posts/p1');

    await user.click(invite);
    await waitFor(() => {
      expect(called('POST /api/v1/notifications/read')).toBeDefined();
    });
    expect(await called('POST /api/v1/notifications/read')?.json()).toEqual({ ids: ['n1'] });
  });

  it('switches one category off in the settings', async () => {
    const answer = (frequency: string) => () =>
      json(200, { preferences: [{ category: 'replies', channel: 'in_app', frequency }] });
    const called = server({
      'GET /api/v1/me/notification-preferences': answer('instant'),
      'PUT /api/v1/me/notification-preferences': answer('off'),
    });
    open('/account?tab=notifications');
    const user = userEvent.setup();

    const box = await screen.findByRole('checkbox', { name: 'Відповіді на мої дописи' });
    expect(box).toBeChecked();
    await user.click(box);
    await waitFor(() => {
      expect(box).not.toBeChecked();
    });
    expect(await called('PUT /api/v1/me/notification-preferences')?.json()).toEqual({
      preferences: [{ category: 'replies', channel: 'in_app', frequency: 'off' }],
    });
  });
});
