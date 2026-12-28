import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createQueryClient } from '@/app/queryClient';
import { routes } from '@/app/routes';

import { backdrop } from './backgrounds';
import { ItemPreview } from './ItemPreview';
import { marksFor, variablesFor } from './look';
import { overlay, stopTrying } from './preview';

const ME = {
  id: '6f1c',
  email: 'lesia@example.com',
  email_verified: true,
  has_password: true,
  has_google: false,
  alias: 'Леся',
  slug: 'lesia',
  is_public: false,
  bio: '',
  roles: ['reader'],
  permissions: [],
  may_publish_directly: false,
  appearance: {},
};

const BADGE = {
  id: 'i1',
  slug: 'badge-moon',
  category: 'badge',
  name: 'Місяць',
  description: 'Нічний значок',
  access: 'paid',
  price: 350,
  rarity: 'rare',
  value: { icon: 'moon', shape: 'circle', colours: ['#335577'], shine: false },
  preview_url: null,
  unlock_rule: null,
  available_until: null,
  created_at: '2026-12-01T00:00:00Z',
  position: 1,
  owned: false,
  equipped: false,
};

function json(status: number, body: unknown): Response {
  return new Response(body === null ? null : JSON.stringify(body), {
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
    const answer = answers[key];
    return Promise.resolve(
      answer ? answer() : json(404, { error: { code: 'not_found', message: '' } }),
    );
  });
  return asked;
}

function open(path: string) {
  render(
    <QueryClientProvider client={createQueryClient()}>
      <RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />
    </QueryClientProvider>,
  );
}

const shop = (balance: number, over: Partial<typeof BADGE> = {}) => ({
  'GET /api/v1/me': () => json(200, ME),
  'GET /api/v1/shop': () => json(200, { balance, items: [{ ...BADGE, ...over }] }),
  'GET /api/v1/shop/designs': () => json(200, [BADGE]),
});

afterEach(() => {
  stopTrying();
});

describe('the shop', () => {
  it('buys only after a confirmation, telling the server the price that was shown', async () => {
    const asked = server({
      ...shop(500),
      'POST /api/v1/shop/items/i1/purchase': () => json(200, { balance: 150, charged: 350 }),
    });
    open('/shop');
    await userEvent.click(await screen.findByRole('button', { name: 'Придбати' }));
    expect(asked.some((r) => r.method === 'POST')).toBe(false);
    const dialog = screen.getByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: /Придбати за 350/ }));
    expect(await within(dialog).findByText('Предмет уже в твоїй колекції.')).toBeVisible();
    const sent = asked.find((r) => r.url.endsWith('/purchase'));
    expect(await sent?.json()).toEqual({ expected_price: 350 });
  });

  it('says how much is missing instead of offering to buy', async () => {
    server(shop(100));
    open('/shop');
    await userEvent.click(await screen.findByRole('button', { name: 'Придбати' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText(/заробити ще 250 Іскорок/)).toBeVisible();
    expect(within(dialog).queryByRole('button', { name: /Придбати за/ })).toBeNull();
  });

  it('keeps a tried-on item unsaved until it is applied', async () => {
    const asked = server({
      ...shop(0, { owned: true }),
      'PUT /api/v1/me/appearance': () => json(200, { appearance: { badge: 'badge-moon' } }),
    });
    open('/shop?tab=collection');
    await userEvent.click(await screen.findByRole('button', { name: 'Приміряти' }));
    expect(asked.some((r) => r.method === 'PUT')).toBe(false);
    await userEvent.click(await screen.findByRole('button', { name: 'Застосувати' }));
    const sent = asked.find((r) => r.method === 'PUT');
    expect(await sent?.json()).toEqual({ slots: { badge: 'badge-moon' } });
  });
});

const piece = (slug: string, category: string, value: object, owned: boolean) => ({
  ...BADGE,
  id: slug,
  slug,
  category,
  name: slug,
  value,
  owned,
  price: 100,
});

describe('a ready-made outfit', () => {
  const items = [
    piece('theme-gazette', 'theme', { mode: 'light', paper: '#fafaf7', margin: '#8a1010' }, true),
    piece('style-classic', 'style', { shape: 'classic' }, false),
    piece('paper-newsprint', 'paper', { paper: '#e6e3da', ink: '#1c1b18', line: '#b3aea0' }, true),
  ];
  const answers = {
    'GET /api/v1/me': () => json(200, ME),
    'GET /api/v1/shop': () => json(200, { balance: 500, items }),
    'GET /api/v1/shop/designs': () => json(200, items),
  };

  it('dresses the page while it is tried on, and can be compared with how it was', async () => {
    server(answers);
    open('/shop');
    await userEvent.click(await screen.findByRole('button', { name: /Приміряти образ «Ранкова/ }));
    expect(screen.getByText('Попередній перегляд')).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Як було' }));
    expect(screen.getByText('Так було')).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Як стане' }));
    expect(screen.getByText('Попередній перегляд')).toBeVisible();
  });

  it('buys only the missing pieces, then puts the whole look on', async () => {
    const asked = server({
      ...answers,
      'POST /api/v1/shop/items/style-classic/purchase': () =>
        json(200, { balance: 400, charged: 100 }),
      'PUT /api/v1/me/appearance': () => json(200, { appearance: {} }),
    });
    open('/shop');
    await userEvent.click(await screen.findByRole('button', { name: /Вдягнути образ «Ранкова/ }));
    await userEvent.click(
      await screen.findByRole('button', { name: /Придбати й вдягнути за 100/ }),
    );
    await waitFor(() => {
      expect(asked.some((r) => r.method === 'PUT')).toBe(true);
    });
    expect(asked.filter((r) => r.url.endsWith('/purchase'))).toHaveLength(1);
    expect(await asked.find((r) => r.method === 'PUT')?.json()).toEqual({
      slots: {
        theme: 'theme-gazette',
        accent: null,
        font: null,
        style: 'style-classic',
        background: null,
        paper: 'paper-newsprint',
      },
    });
  });
});

describe('what an item changes on the page', () => {
  const design = (category: string, value: object) =>
    piece(category, category, value, true) as never;

  it('marks the page with the style and the way titles are set', () => {
    const look = {
      style: design('style', { shape: 'comic' }),
      font: design('font', {
        interface: 'manrope',
        display: 'oswald',
        reading: 'lora',
        title: 'caps',
      }),
    };
    const variables = variablesFor(look, 'light');
    expect(variables['--rule']).toBe('var(--ink)');
    expect(variables['--face-display']).toContain('Oswald');
    expect(marksFor(look, variables)).toEqual({ style: 'comic', title: 'caps', font: '' });
  });

  it('drops the second colour of a theme when an accent of one colour is worn over it', () => {
    const theme = design('theme', {
      mode: 'light',
      paper: '#ffffff',
      margin: '#b00016',
      second: '#0b3aa8',
    });
    expect(variablesFor({ theme }, 'light')['--margin-2']).toBe('#0b3aa8');
    const accent = design('accent', { light: '#1f2937', dark: '#dfe6f3' });
    expect(variablesFor({ theme, accent }, 'light')).not.toHaveProperty('--margin-2');
  });
});

describe('a bookplate', () => {
  it('carries the name of its owner', () => {
    const design = piece(
      'bookplate-quill',
      'bookplate',
      { icon: 'feather', border: 'double', paper: '#f7f0e1', ink: '#3a2412' },
      true,
    ) as never;
    render(<ItemPreview item={design} name="Леся" />);
    expect(screen.getByRole('img', { name: /Екслібрис.*Леся/ })).toHaveTextContent('Леся');
  });
});

describe('backgrounds', () => {
  it.each(['leaves', 'snowflakes', 'moons', 'quills'])('draws the pattern %s', (pattern) => {
    const value = { kind: 'texture', pattern, colours: ['#7a78b8', '#a98a5c'] };
    const drawn = decodeURIComponent(backdrop(value, null)?.image ?? '');
    expect(drawn).toContain('#7a78b8');
    expect(drawn).not.toMatch(/undefined|NaN/);
  });

  it.each([
    ['bookshelf', false, undefined],
    ['lighthouse', false, undefined],
    ['winter', true, 'fall'],
    ['fireflies', true, 'twinkle'],
  ])('draws %s and moves it only when it should', (art, motion, how) => {
    const drawn = backdrop({ kind: 'art', art, motion }, null);
    expect(decodeURIComponent(drawn?.image ?? 'undefined')).not.toMatch(/undefined|NaN/);
    expect(drawn?.motion).toBe(how);
  });
});

describe('rewards', () => {
  it('claims the daily gift', async () => {
    const asked = server({
      'GET /api/v1/me': () => json(200, ME),
      'GET /api/v1/me/rewards': () =>
        json(200, {
          balance: 0,
          daily_available: true,
          daily_amount: 10,
          streak: 0,
          streak_goal: 7,
          streak_amount: 40,
          rules: [],
          achievements: [],
          lottery: { available: true, won: null, prizes: [] },
          wheel: { cost: 30, daily_limit: 10, spins_today: 0, segments: [] },
          letters: { available: true, opened: null, prizes: [] },
          next_reset: '2026-12-17T00:00:00+02:00',
        }),
      'POST /api/v1/me/rewards/daily': () => json(200, { paid: 10 }),
    });
    open('/rewards');
    await userEvent.click(await screen.findByRole('button', { name: /Забрати 10/ }));
    expect(await screen.findByText(/Отримано 10/)).toBeVisible();
    expect(asked.filter((r) => r.url.endsWith('/daily'))).toHaveLength(1);
  });
});

describe('the month and invitations', () => {
  const REWARDS = {
    balance: 0,
    daily_available: false,
    daily_amount: 10,
    streak: 1,
    streak_goal: 7,
    streak_amount: 40,
    rules: [],
    achievements: [],
    lottery: { available: true, won: null, prizes: [] },
    wheel: { cost: 30, daily_limit: 10, spins_today: 0, segments: [] },
    letters: { available: true, opened: null, prizes: [] },
    next_reset: '2026-12-17T00:00:00+02:00',
  };
  const task = { code: 'gift', title: 'Подарунок', hint: 'Опублікуй 2 твори', goal: 2, amount: 60 };

  it('shows what is paid, what is left and the link for friends', async () => {
    server({
      'GET /api/v1/me': () => json(200, ME),
      'GET /api/v1/me/rewards': () => json(200, REWARDS),
      'GET /api/v1/me/month': () =>
        json(200, {
          month: '2026-12',
          title: 'Зимова скринька',
          lead: 'Рік добігає кінця.',
          tasks: [
            { ...task, progress: 1, paid: false },
            { ...task, code: 'snow', title: 'Сніжинка', progress: 2, paid: true },
          ],
          done: 1,
          needed: 4,
          finale: 200,
          finale_paid: false,
          ends_at: '2026-12-31T22:00:00Z',
          days_left: 5,
          completed: 0,
        }),
      'GET /api/v1/me/invitations': () =>
        json(200, {
          code: 'abc',
          link: 'https://site.test/register?invite=abc',
          joined: 2,
          settled: 1,
          bonus_inviter: 100,
          bonus_friend: 50,
          visits_needed: 3,
          month_limit: 10,
          paid_this_month: 1,
        }),
    });
    open('/rewards');
    expect(await screen.findByRole('heading', { name: /Зимова скринька/ })).toBeVisible();
    expect(screen.getByRole('progressbar', { name: 'Подарунок: 1 з 2' })).toBeVisible();
    expect(screen.queryByRole('progressbar', { name: /Сніжинка/ })).toBeNull();
    expect(screen.getByText('Ще 5 днів')).toBeVisible();
    expect(await screen.findByLabelText('Твоє посилання')).toHaveValue(
      'https://site.test/register?invite=abc',
    );
  });

  it('carries the code of a friend into the registration', async () => {
    const asked = server({
      'GET /api/v1/me': () => json(401, { error: { code: 'x', message: 'x', fields: {} } }),
      'GET /api/v1/invitations/abc': () => json(200, { alias: 'Ада', bonus: 50 }),
      'POST /api/v1/auth/register': () => json(201, ME),
    });
    open('/register?invite=abc');
    expect(await screen.findByText('Тебе запрошує Ада')).toBeVisible();
    expect(screen.getByRole('link', { name: /через Google/ })).toHaveAttribute(
      'href',
      '/api/v1/auth/google?next=%2Freader&invite=abc',
    );
    await userEvent.type(screen.getByLabelText('Псевдонім'), 'Друг');
    await userEvent.type(screen.getByLabelText('Електронна адреса'), 'f@example.com');
    await userEvent.type(screen.getByLabelText('Пароль'), 'довгий пароль 42');
    await userEvent.click(screen.getByRole('checkbox', { name: /Умов/i }));
    await userEvent.click(screen.getByRole('button', { name: 'Створити обліковий запис' }));
    await waitFor(() => {
      expect(asked.some((r) => r.url.endsWith('/auth/register'))).toBe(true);
    });
    const sent = asked.find((r) => r.url.endsWith('/auth/register'));
    expect(await sent?.json()).toMatchObject({
      alias: 'Друг',
      invite: 'abc',
      // Open only when asked for.
      is_public: false,
    });
  });
});

describe('overlay', () => {
  it('lays what is tried on over what is worn, and can take a slot off', () => {
    expect(
      overlay({ badge: 'a', frame: 'b' }, { badge: null, icon: { slug: 'c' } as never }),
    ).toEqual({ frame: 'b', icon: 'c' });
  });
});
