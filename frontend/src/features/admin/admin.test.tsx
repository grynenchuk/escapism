import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { createQueryClient } from '@/app/queryClient';
import { routes } from '@/app/routes';

import { change, count } from './format';
import { rangeOf } from './period';

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const missing = () => json(404, { error: { code: 'not_found', message: 'Немає', fields: {} } });

function server(permissions: string[], answers: Record<string, () => Response> = {}) {
  const asked: Request[] = [];
  const me = {
    id: 'me',
    email: 'staff@example.test',
    email_verified: true,
    has_password: true,
    has_google: false,
    alias: 'Служба',
    slug: 'staff',
    is_public: true,
    bio: '',
    roles: [],
    permissions,
    may_publish_directly: true,
    appearance: {},
  };
  vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
    const request = input instanceof Request ? input : new Request(input);
    asked.push(request.clone());
    const key = `${request.method} ${new URL(request.url).pathname}`;
    if (key === 'GET /api/v1/me') return Promise.resolve(json(200, me));
    return Promise.resolve((answers[key] ?? missing)());
  });
  return asked;
}

function open(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={createQueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

const EMPTY = () => json(200, { items: [], total: 0 });

const WORK = {
  id: 'w1',
  slug: 'lystia',
  title: 'Листя',
  format: 'post',
  state: 'published',
  author_id: 'a1',
  author: 'Леся',
  category_id: null,
  category: null,
  view_count: 7,
  word_count: 120,
  created_at: '2026-12-01T10:00:00Z',
  published_at: '2026-12-02T10:00:00Z',
  hidden_at: null,
  hidden_reason: null,
};

describe('administration numbers', () => {
  it('counts periods in calendar days', () => {
    expect(rangeOf('7', '', '', '2026-03-02')).toEqual({ start: '2026-02-24', end: '2026-03-02' });
    expect(rangeOf('prev_month', '', '', '2026-01-15')).toEqual({
      start: '2025-12-01',
      end: '2025-12-31',
    });
    expect(rangeOf('year', '', '', '2026-12-21').start).toBe('2026-01-01');
    // A reversed choice is not sent to the server.
    expect(rangeOf('custom', '2026-05-02', '2026-05-01', '2026-05-31')).toEqual({
      start: '2026-05-02',
      end: '2026-05-31',
    });
  });

  it('keeps the unknown apart from zero', () => {
    expect(count(null)).toBe('—');
    expect(count(0)).toBe('0');
    expect(change(null, 3)).toBeNull();
    expect(change(5, 0)).toEqual({ percent: null, direction: 'up' });
    expect(change(5, 10)).toEqual({ percent: -50, direction: 'down' });
  });
});

describe('administration access', () => {
  it('sends a reader away without asking for anything', async () => {
    const asked = server([]);
    const router = open('/admin');
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/reader');
    });
    expect(asked.some((request) => request.url.includes('/api/v1/admin/'))).toBe(false);
  });

  it('shows a moderator only their sections, starting with the first one', async () => {
    server(['comment.moderate', 'user.view'], { 'GET /api/v1/admin/users': EMPTY });
    const router = open('/admin');
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/admin/users');
    });
    const nav = await screen.findByRole('navigation', { name: 'Розділи адміністрування' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Користувачі', 'Коментарі']);
  });

  it('moves the old moderation address to the comments', async () => {
    server(['comment.moderate'], { 'GET /api/v1/admin/posts': EMPTY });
    const router = open('/moderation');
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/admin/comments');
    });
    expect(await screen.findByText('За цими умовами нічого немає.')).toBeInTheDocument();
  });
});

describe('administration of works', () => {
  it('hides a work only with a reason', async () => {
    const asked = server(['work.edit_any'], {
      'GET /api/v1/admin/works/w1': () =>
        json(200, {
          work: WORK,
          texts: [{ title: 'Листя', body: 'Текст' }],
          views: [],
          views_tracked_since: null,
          history: [],
        }),
      'GET /api/v1/categories': () => json(200, []),
      'PUT /api/v1/admin/works/w1/hidden': () => new Response(null, { status: 204 }),
    });
    open('/admin/works/w1');
    await userEvent.click(await screen.findByRole('button', { name: 'Приховати твір: Листя' }));
    expect(asked.some((request) => request.method === 'PUT')).toBe(false);
    await userEvent.type(screen.getByRole('textbox', { name: 'Причина' }), 'Порушення правил');
    await userEvent.click(screen.getByRole('button', { name: 'Приховати твір' }));
    await waitFor(() => {
      expect(asked.some((request) => request.method === 'PUT')).toBe(true);
    });
    const sent = asked.find((request) => request.method === 'PUT');
    expect(await sent?.json()).toEqual({ reason: 'Порушення правил' });
  });

  it('offers to retry when the list does not load', async () => {
    server(['work.edit_any']);
    open('/admin/works');
    expect(await screen.findByText('Не вдалося завантажити')).toBeInTheDocument();
  });
});

describe('administration of organisers', () => {
  it('grants a right to a person found by name', async () => {
    const person = {
      id: 'u1',
      email: 'lesia@example.test',
      alias: 'Леся',
      slug: 'lesia',
      status: 'active',
      status_reason: null,
      roles: ['reader'],
      email_verified: true,
      created_at: '2026-12-01T10:00:00Z',
      last_seen_at: null,
      published_works: 0,
    };
    const asked = server(['organizers.manage', 'user.view'], {
      'GET /api/v1/admin/contest-qualifications': EMPTY,
      'GET /api/v1/admin/users': () => json(200, { items: [person], total: 1 }),
      'POST /api/v1/admin/contest-qualifications': () => json(201, {}),
    });
    open('/admin/organizers');
    expect(await screen.findByRole('button', { name: 'Спершу обери людину' })).toBeDisabled();
    await userEvent.type(screen.getByRole('searchbox', { name: 'Пошук людини' }), 'Лес');
    await userEvent.click(await screen.findByRole('button', { name: /Леся.*Обрати/ }));
    await userEvent.click(screen.getByRole('radio', { name: /Суддя/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Надати: Леся' }));
    expect(await screen.findByText('Повноваження надано: Леся')).toBeInTheDocument();
    const sent = asked.find(
      (request) => request.method === 'POST' && request.url.endsWith('contest-qualifications'),
    );
    expect(await sent?.json()).toMatchObject({ user: 'lesia', kind: 'judge', level: null });
  });
});

describe('administration filters', () => {
  it('folds the rare filters, counts the chosen ones and resets them', async () => {
    server(['user.view'], { 'GET /api/v1/admin/users': EMPTY });
    const router = open('/admin/users?role=author');
    const more = await screen.findByRole('button', { name: /Фільтри/ });
    expect(more).toHaveAttribute('aria-expanded', 'true');
    expect(more).toHaveTextContent('1');
    await userEvent.click(screen.getByRole('button', { name: 'Скинути фільтри' }));
    expect(router.state.location.search).toBe('');
    await userEvent.click(more);
    expect(more).toHaveAttribute('aria-expanded', 'false');
  });

  it('keeps the menu on the pages with addresses of their own', async () => {
    server(['economy.manage']);
    open('/economy');
    const nav = await screen.findByRole('navigation', { name: 'Розділи адміністрування' });
    expect(within(nav).getByRole('link', { name: 'Економіка' })).toHaveAttribute(
      'aria-current',
      'page',
    );
  });
});

describe('what people use most', () => {
  it('orders pages and functions and names the unused ones', async () => {
    server(['analytics.view'], {
      'GET /api/v1/admin/dashboard': () =>
        json(200, {
          period: {
            start: '2026-12-01',
            end: '2026-12-30',
            previous_start: '2026-11-01',
            previous_end: '2026-11-30',
            bucket: 'day',
          },
          metrics: [],
          totals: {},
          failed_jobs: 0,
          genres: [],
          formats: [],
          weekdays: null,
          top_works: [],
          top_authors: [],
          latest_users: [],
          latest_works: [],
        }),
      'GET /api/v1/admin/analytics/traffic': () =>
        json(200, {
          sections: [
            { label: 'shop', value: 2 },
            { label: 'read', value: 9 },
          ],
        }),
      'GET /api/v1/admin/analytics/engagement': () =>
        json(200, {
          features: [
            { key: 'duels', actions: 0, people: 0 },
            { key: 'posts', actions: 3, people: 2 },
            { key: 'reactions', actions: 8, people: 4 },
          ],
        }),
    });
    open('/admin');
    const pages = await screen.findByRole('list', { name: 'Найпопулярніші сторінки' });
    expect(
      within(pages)
        .getAllByRole('listitem')
        .map((one) => one.textContent),
    ).toEqual(['Каталог9', 'Магазин2']);
    const functions = await screen.findByRole('list', { name: 'Найпопулярніші функції' });
    expect(within(functions).getAllByRole('listitem')[0]).toHaveTextContent('Реакції · людей: 48');
    expect(screen.getByText('Ніхто не користувався: Виклики на дуель.')).toBeInTheDocument();
  });
});

describe('administration of Premium', () => {
  it('lists the loyal ones and switches to those whose Premium is fading', async () => {
    const member = {
      user_id: 'u1',
      alias: 'Богдана',
      purchases: 3,
      spent: 4200,
      streak_days: 90,
      level: 'regular',
      last_plan_days: 30,
      until: '2026-12-25T10:00:00Z',
      active: true,
      balance: 100,
      short: 1300,
    };
    const asked = server(['economy.manage'], {
      'GET /api/v1/admin/premium': () =>
        json(200, {
          buyers: 4,
          active: 2,
          returning: 1,
          fading: 1,
          spent: 6300,
          items: [member],
          total: 1,
        }),
    });
    const router = open('/admin/premium');
    const club = await screen.findByRole('table');
    expect(within(club).getByRole('link', { name: 'Богдана' })).toHaveAttribute(
      'href',
      '/admin/users/u1',
    );
    expect(club).toHaveTextContent('Постійний');
    expect(club).toHaveTextContent(/бракує 1.300/);
    await userEvent.click(screen.getByRole('button', { name: 'Згасаючі свічки' }));
    expect(router.state.location.search).toBe('?view=fading');
    await waitFor(() => {
      expect(asked.some((request) => request.url.includes('view=fading'))).toBe(true);
    });
  });
});
