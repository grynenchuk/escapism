import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { createQueryClient } from '@/app/queryClient';
import { routes } from '@/app/routes';

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** A visitor when `permissions` is null. */
function server(permissions: string[] | null, answers: Record<string, () => Response> = {}) {
  const asked: Request[] = [];
  const me = {
    id: 'me',
    email: 'lesia@example.test',
    email_verified: true,
    has_password: true,
    has_google: false,
    alias: 'Леся',
    slug: 'lesia',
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
    if (key === 'GET /api/v1/me')
      return Promise.resolve(permissions ? json(200, me) : json(401, { error: {} }));
    const answer = answers[key];
    return Promise.resolve(
      answer ? answer() : json(404, { error: { code: 'not_found', message: 'Немає' } }),
    );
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
const sent = (asked: Request[], method: string) => asked.find((one) => one.method === method);

const PAGE = {
  title: 'Підтримай нас',
  body: 'Дякуємо',
  updated_at: null,
  methods: [
    {
      id: 'm1',
      name: 'Банка',
      description: '',
      url: 'https://send.example.test/jar',
      details: '0000 1111',
      hidden: false,
    },
  ],
};

describe('supporting the site', () => {
  it('shows a visitor the ways and the links under the page', async () => {
    server(null, { 'GET /api/v1/support': () => json(200, PAGE) });
    open('/support');
    expect(await screen.findByRole('heading', { level: 1, name: 'Підтримай нас' })).toBeVisible();
    expect(screen.getByText('0000 1111')).toBeVisible();
    expect(screen.getByRole('link', { name: /send\.example\.test/ })).toHaveAttribute(
      'href',
      'https://send.example.test/jar',
    );
    const footer = screen.getByRole('navigation', { name: "Зворотний зв'язок" });
    expect(within(footer).getByRole('link', { name: 'Запропонувати' })).toBeVisible();
  });

  it('says so while there is nothing yet', async () => {
    server(null, { 'GET /api/v1/support': () => json(200, { ...PAGE, methods: [] }) });
    open('/support');
    expect(await screen.findByText('Способи підтримки ще готуються')).toBeVisible();
  });

  it('is saved whole from the administration', async () => {
    const asked = server(['support.manage'], {
      'GET /api/v1/admin/support': () => json(200, PAGE),
      'PUT /api/v1/admin/support': () => json(200, PAGE),
    });
    open('/admin/support');
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Додати спосіб' }));
    const names = screen.getAllByRole('textbox', { name: 'Назва' });
    await user.type(names[1] as HTMLElement, 'Картка');
    await user.click(screen.getByRole('button', { name: 'Вище: Картка' }));
    await user.click(screen.getByRole('button', { name: 'Зберегти сторінку' }));
    await screen.findByText('Сторінку збережено');
    const body = (await sent(asked, 'PUT')?.json()) as { methods: Record<string, unknown>[] };
    expect(body.methods.map((method) => method['name'])).toEqual(['Картка', 'Банка']);
    expect(body.methods[1]).not.toHaveProperty('id');
  });
});

const NONE = { tiktok: '', threads: '', instagram: '', telegram: '', facebook: '' };

describe('where to find us', () => {
  it('shows a visitor only the networks that are filled in', async () => {
    server(null, {
      'GET /api/v1/socials': () => json(200, { ...NONE, telegram: 'https://t.me/escapism' }),
    });
    open('/find-us');
    const list = await screen.findByRole('list', { name: 'Наші соцмережі' });
    const links = within(list).getAllByRole('link');
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute('href', 'https://t.me/escapism');
    expect(links[0]).toHaveTextContent('Telegram');
    const footer = screen.getByRole('navigation', { name: "Зворотний зв'язок" });
    expect(within(footer).getByRole('link', { name: 'Де нас шукати' })).toBeVisible();
  });

  it('says so while no network is filled in', async () => {
    server(null, { 'GET /api/v1/socials': () => json(200, NONE) });
    open('/find-us');
    expect(await screen.findByText('Сторінки в соцмережах ще готуються')).toBeVisible();
    expect(screen.queryByRole('list', { name: 'Наші соцмережі' })).not.toBeInTheDocument();
  });

  it('is filled and cleared from the administration', async () => {
    const asked = server(['socials.manage'], {
      'GET /api/v1/socials': () => json(200, { ...NONE, tiktok: 'https://tiktok.com/@old' }),
      'PUT /api/v1/admin/socials': () =>
        json(200, { ...NONE, threads: 'https://threads.net/@escapism' }),
    });
    open('/admin/socials');
    const user = userEvent.setup();
    await user.clear(await screen.findByRole('textbox', { name: 'TikTok' }));
    await user.type(screen.getByRole('textbox', { name: 'Threads' }), 'threads.net/@escapism');
    await user.click(screen.getByRole('button', { name: 'Зберегти' }));
    await screen.findByText('Посилання збережено');
    expect(await sent(asked, 'PUT')?.json()).toEqual({ ...NONE, threads: 'threads.net/@escapism' });
    expect(screen.getByRole('textbox', { name: 'Threads' })).toHaveValue(
      'https://threads.net/@escapism',
    );
  });
});

describe('complaints and suggestions', () => {
  it('sends a general complaint and shows the refusal of a repeat', async () => {
    let first = true;
    const asked = server([], {
      'GET /api/v1/me/complaints': EMPTY,
      'POST /api/v1/complaints': () => {
        const answer = first
          ? json(409, {
              error: { code: 'already_reported', message: 'Ти вже скаржишся на це.', fields: {} },
            })
          : json(201, {});
        first = false;
        return answer;
      },
    });
    open('/complaint');
    const user = userEvent.setup();
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Причина' }), 'spam');
    await user.type(screen.getByRole('textbox', { name: 'Що сталося' }), 'Хтось шле рекламу всім');
    await user.click(screen.getByRole('button', { name: 'Надіслати скаргу' }));
    expect(await screen.findByText('Ти вже скаржишся на це.')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Надіслати скаргу' }));
    expect(await screen.findByText('Скаргу надіслано')).toBeVisible();
    expect(await sent(asked, 'POST')?.json()).toMatchObject({
      target_type: 'general',
      target: '',
      reason: 'spam',
    });
  });

  it('sends a suggestion without a category', async () => {
    const asked = server([], {
      'GET /api/v1/me/suggestions': EMPTY,
      'POST /api/v1/suggestions': () => json(201, {}),
    });
    open('/suggest');
    const user = userEvent.setup();
    await user.type(await screen.findByRole('textbox', { name: 'Тема' }), 'Нічний режим');
    await user.type(screen.getByRole('textbox', { name: 'Пропозиція' }), 'Зробіть ще темніший');
    await user.click(screen.getByRole('button', { name: 'Надіслати пропозицію' }));
    expect(await screen.findByText('Дякуємо! Пропозицію надіслано.')).toBeVisible();
    expect(await sent(asked, 'POST')?.json()).toEqual({
      topic: 'Нічний режим',
      body: 'Зробіть ще темніший',
      category: null,
    });
  });

  it('asks a visitor to sign in first', async () => {
    server(null);
    const router = open('/suggest');
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/sign-in');
    });
  });

  it('lets a moderator decide a complaint and hide the post', async () => {
    const complaint = {
      id: 'c1',
      target_type: 'post',
      target_id: 'p1',
      target_label: 'Допис від Марти',
      excerpt: 'Купуйте',
      link: '/posts/p1',
      reason: 'spam',
      details: '',
      status: 'new',
      answer: '',
      created_at: '2026-12-20T10:00:00Z',
      decided_at: null,
      reporter: { id: 'u1', alias: 'Леся', slug: 'lesia' },
      decided_by: null,
      same: 2,
      state: 'visible',
    };
    const asked = server(['complaint.review', 'comment.moderate'], {
      'GET /api/v1/admin/complaints': () => json(200, { items: [complaint], total: 1 }),
      'PUT /api/v1/admin/complaints/c1': () => new Response(null, { status: 204 }),
    });
    open('/admin/complaints');
    const user = userEvent.setup();
    expect(await screen.findByText(/відкритих скарг на це: 2/)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Приховати: Допис від Марти' })).toBeVisible();
    await user.type(screen.getByRole('textbox', { name: 'Відповідь заявнику' }), 'Приберемо');
    // The state filter has a button of the same name: the decision is the one inside the list.
    const list = screen.getByRole('list', { name: 'Скарги' });
    await user.click(within(list).getByRole('button', { name: 'Вжито заходів' }));
    await waitFor(() => {
      expect(sent(asked, 'PUT')).toBeDefined();
    });
    expect(await sent(asked, 'PUT')?.json()).toEqual({ status: 'resolved', answer: 'Приберемо' });
  });

  it('keeps the queues from those who may not decide', async () => {
    const asked = server(['user.view'], { 'GET /api/v1/admin/users': EMPTY });
    const router = open('/admin/complaints');
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/admin/users');
    });
    expect(asked.some((one) => one.url.includes('/admin/complaints'))).toBe(false);
  });
});
