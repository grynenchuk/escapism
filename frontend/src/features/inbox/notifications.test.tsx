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

function server(answers: Record<string, (url: URL) => Response>) {
  const asked: Request[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
    const request = input instanceof Request ? input : new Request(input);
    asked.push(request.clone());
    const key = `${request.method} ${new URL(request.url).pathname}`;
    const answer = answers[key] ?? (key === 'GET /api/v1/me' ? () => json(200, ME) : undefined);
    return Promise.resolve(
      answer
        ? answer(new URL(request.url))
        : json(404, { error: { code: 'not_found', message: 'Не знайдено.' } }),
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

  it('keeps the numbers by kind whatever the filters, and leads to the very comment', async () => {
    const entry = (id: string, kind: string, read: boolean) => ({
      ...NOTE,
      id,
      kind,
      read,
      group_key: id,
      post_id: `p-${id}`,
      work_slug: 'sea',
      work_title: 'Море',
      target: { type: 'post', id: `p-${id}`, slug: null, title: null },
    });
    const list = [entry('c1', 'work_comment', false), entry('r1', 'reply', true)];
    const asked: string[] = [];
    server({
      'GET /api/v1/notifications': (url) => {
        const unread = url.searchParams.get('unread') === 'true';
        const kind = url.searchParams.get('kind');
        asked.push(`${String(unread)} ${String(kind)}`);
        return json(
          200,
          list.filter((note) => !(unread && note.read) && (!kind || note.kind === kind)),
        );
      },
      // More than the page that is loaded.
      'GET /api/v1/notifications/kinds': () =>
        json(200, [
          { kind: 'work_comment', count: 7 },
          { kind: 'reply', count: 41 },
        ]),
      'GET /api/v1/me/counts': () => json(200, { notifications: 5, messages: 0 }),
    });
    open('/notifications');
    const user = userEvent.setup();
    const numbers = () => {
      expect(screen.getByRole('button', { name: /^Коментарі до творів/ })).toHaveTextContent('7');
      expect(screen.getByRole('button', { name: /^Відповіді/ })).toHaveTextContent('41');
      expect(screen.getByRole('tab', { name: /^Непрочитані/ })).toHaveTextContent('5');
    };

    const comment = await screen.findByRole('link', { name: /коментує твій твір «Море»/ });
    expect(comment).toHaveAttribute('href', '/posts/p-c1');
    await waitFor(numbers);

    await user.click(screen.getByRole('tab', { name: /^Непрочитані/ }));
    await waitFor(() => {
      expect(asked).toContain('true null');
    });
    expect(screen.queryByRole('link', { name: /відповідає тобі/ })).not.toBeInTheDocument();
    numbers();

    await user.click(screen.getByRole('button', { name: /^Відповіді/ }));
    expect(await screen.findByText('Тут порожньо')).toBeInTheDocument();
    expect(asked).toContain('true reply');
    numbers();
  });

  it('takes what is read off the counter at once', async () => {
    let answer: (response: Response) => void = () => undefined;
    server({
      'GET /api/v1/notifications': () => json(200, [NOTE]),
      'GET /api/v1/me/counts': () => json(200, { notifications: 3, messages: 0 }),
    });
    const fetched = vi.mocked(globalThis.fetch).getMockImplementation();
    vi.mocked(globalThis.fetch).mockImplementation((input, init) =>
      input instanceof Request && input.url.endsWith('/notifications/read')
        ? new Promise((resolve) => {
            answer = resolve;
          })
        : (fetched?.(input, init) ?? Promise.reject(new Error('no server'))),
    );
    open('/notifications');
    const user = userEvent.setup();
    expect(await screen.findByText('3 нових подій')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Прочитати всі' }));
    // The server has not answered yet.
    expect(await screen.findByText('Усе прочитано')).toBeInTheDocument();
    answer(json(204, null));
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

    const box = await screen.findByRole('checkbox', {
      name: 'Коментарі до моїх творів і відповіді мені',
    });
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
