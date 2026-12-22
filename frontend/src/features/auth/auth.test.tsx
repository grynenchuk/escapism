import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { createQueryClient } from '@/app/queryClient';
import { routes } from '@/app/routes';
import { api, unwrap } from '@/shared/api/client';

const ME = {
  id: '6f1c',
  email: 'lesia@example.com',
  email_verified: false,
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

function json(status: number, body: unknown): Response {
  return new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const refused = { error: { code: 'not_authenticated', message: 'Увійди, щоб продовжити.' } };

/** A server that answers by path, and records what it was asked. */
function server(answers: Record<string, () => Response>) {
  const asked: Request[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
    const request = input instanceof Request ? input : new Request(input);
    asked.push(request);
    const key = `${request.method} ${new URL(request.url).pathname}`;
    const answer = answers[key];
    return Promise.resolve(
      answer ? answer() : json(404, { error: { code: 'not_found', message: '' } }),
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

describe('the API client', () => {
  it('marks every request as coming from the site', async () => {
    const asked = server({ 'GET /api/v1/me': () => json(200, ME) });
    await unwrap(api.GET('/api/v1/me'));
    expect(asked[0]?.headers.get('X-Requested-With')).toBe('escapism');
  });

  it('renews an expired session once and repeats the request', async () => {
    let first = true;
    const asked = server({
      'GET /api/v1/me': () => {
        const answer = first ? json(401, refused) : json(200, ME);
        first = false;
        return answer;
      },
      'POST /api/v1/auth/refresh': () => json(204, null),
    });
    expect(await unwrap(api.GET('/api/v1/me'))).toMatchObject({ alias: 'Леся' });
    expect(asked.map((r) => `${r.method} ${new URL(r.url).pathname}`)).toEqual([
      'GET /api/v1/me',
      'POST /api/v1/auth/refresh',
      'GET /api/v1/me',
    ]);
  });

  it('gives up when the session cannot be renewed', async () => {
    const asked = server({
      'GET /api/v1/me': () => json(401, refused),
      'POST /api/v1/auth/refresh': () => json(401, refused),
    });
    await expect(unwrap(api.GET('/api/v1/me'))).rejects.toMatchObject({ status: 401 });
    expect(asked).toHaveLength(2);
  });

  it('never tries to renew a refused sign-in', async () => {
    const asked = server({
      'POST /api/v1/auth/login': () =>
        json(401, {
          error: { code: 'bad_credentials', message: 'Неправильна адреса або пароль.' },
        }),
    });
    const body = { email: 'a@example.com', password: 'x'.repeat(12) };
    await expect(unwrap(api.POST('/api/v1/auth/login', { body }))).rejects.toMatchObject({
      code: 'bad_credentials',
    });
    expect(asked).toHaveLength(1);
  });
});

describe('signing in', () => {
  it('sends a visitor from a private page to sign in, and back afterwards', async () => {
    let signedIn = false;
    server({
      'GET /api/v1/me': () => (signedIn ? json(200, ME) : json(401, refused)),
      'POST /api/v1/auth/refresh': () => json(401, refused),
      'POST /api/v1/auth/login': () => {
        signedIn = true;
        return json(200, ME);
      },
    });
    const router = open('/account');

    expect(await screen.findByRole('heading', { name: 'Увійти' })).toBeVisible();
    expect(router.state.location.search).toBe('?next=%2Faccount');
    expect(screen.getByRole('link', { name: 'Увійти через Google' })).toHaveAttribute(
      'href',
      '/api/v1/auth/google?next=%2Faccount',
    );

    await userEvent.type(screen.getByLabelText('Електронна адреса'), 'lesia@example.com');
    await userEvent.type(screen.getByLabelText('Пароль'), 'довгий пароль 42');
    await userEvent.click(screen.getByRole('button', { name: 'Увійти' }));

    expect(await screen.findByRole('heading', { name: 'Леся' })).toBeVisible();
    expect(router.state.location.pathname).toBe('/account');
    await userEvent.click(screen.getByRole('link', { name: 'Вхід і безпека' }));
    expect(screen.getByText('Адресу ще не підтверджено.')).toBeVisible();
  });

  it('shows why the sign-in was refused', async () => {
    server({
      'GET /api/v1/me': () => json(401, refused),
      'POST /api/v1/auth/refresh': () => json(401, refused),
      'POST /api/v1/auth/login': () =>
        json(401, {
          error: { code: 'bad_credentials', message: 'Неправильна адреса або пароль.' },
        }),
    });
    open('/sign-in');
    await userEvent.type(await screen.findByLabelText('Електронна адреса'), 'lesia@example.com');
    await userEvent.type(screen.getByLabelText('Пароль'), 'не той пароль');
    await userEvent.click(screen.getByRole('button', { name: 'Увійти' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Неправильна адреса або пароль.');
  });

  it('explains a failed Google sign-in', async () => {
    server({
      'GET /api/v1/me': () => json(401, refused),
      'POST /api/v1/auth/refresh': () => json(401, refused),
    });
    open('/sign-in?error=google_unavailable');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Вхід через Google зараз недоступний',
    );
  });

  it('opens the personal menu, which leads to the person’s profile and settings', async () => {
    server({ 'GET /api/v1/me': () => json(200, ME) });
    open('/');
    await userEvent.click(await screen.findByRole('button', { name: 'Мій простір' }));
    expect(await screen.findByRole('link', { name: /Леся/ })).toHaveAttribute(
      'href',
      `/authors/${ME.slug}`,
    );
    expect(screen.getAllByRole('link', { name: 'Налаштування' })[0]).toHaveAttribute(
      'href',
      '/account',
    );
  });
});

describe('one-time links', () => {
  it('confirms the address with the secret after "#"', async () => {
    const asked = server({
      'GET /api/v1/me': () => json(200, ME),
      'POST /api/v1/auth/verify-email': () => json(204, null),
    });
    open('/verify-email#secret-token-123');
    expect(await screen.findByText('Адресу підтверджено. Дякуємо!')).toBeVisible();
    const verify = asked.filter((r) => r.url.endsWith('/verify-email'));
    expect(verify).toHaveLength(1);
    expect(await verify[0]?.json()).toEqual({ token: 'secret-token-123' });
  });

  it('asks for the whole link when its secret is missing', async () => {
    server({
      'GET /api/v1/me': () => json(401, refused),
      'POST /api/v1/auth/refresh': () => json(401, refused),
    });
    open('/reset-password');
    expect(await screen.findByText('У посиланні бракує частини.')).toBeVisible();
  });
});

describe('a session that ends while a page is open', () => {
  it('sends the person to sign in instead of leaving a dead private page', async () => {
    const other = {
      id: 'b2',
      user_agent: 'Firefox',
      created_at: '2026-12-01T10:00:00Z',
      last_seen_at: '2026-12-01T10:00:00Z',
      current: false,
    };
    server({
      'GET /api/v1/me': () => json(200, ME),
      'GET /api/v1/me/sessions': () => json(200, [other]),
      'DELETE /api/v1/me/sessions/b2': () => json(401, refused),
      'POST /api/v1/auth/refresh': () => json(401, refused),
    });
    const router = open('/account?tab=security');
    await userEvent.click(await screen.findByRole('button', { name: 'Завершити' }));
    expect(await screen.findByRole('heading', { name: 'Увійти' })).toBeVisible();
    expect(router.state.location.pathname).toBe('/sign-in');
  });
});
