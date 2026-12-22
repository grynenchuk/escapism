import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { createQueryClient } from '@/app/queryClient';
import { routes } from '@/app/routes';

import { draftOf, inputOf, problems } from './form';
import { fromWallTime, toWallTime } from './time';
import type { EventItem } from './types';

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

const EVENT: EventItem = {
  id: 'e1',
  organizer_id: 'u2',
  community_id: null,
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
  registration_open: true,
  slug: 'winter',
  title: 'Зимові читання',
  summary: 'Читаємо вголос',
  description: 'Приносьте тексти.',
  category: '',
  tags: ['поезія'],
  type: 'meetup',
  status: 'published',
  privacy: 'public',
  starts_at: '2030-01-10T15:00:00Z',
  ends_at: '2030-01-10T17:00:00Z',
  timezone: 'Europe/Kyiv',
  format: 'offline',
  location: 'Київ',
  online_url: null,
  capacity: 10,
  terms: '',
  price_minor: null,
  currency: 'UAH',
  phase: 'upcoming',
  participants_count: 2,
  waitlist_count: 0,
  my_status: null,
  can_manage: false,
  organizer: { alias: 'Остап', slug: 'ostap', appearance: {} },
  community: null,
  cover_url: null,
  images: [],
  registration_mode: 'open',
  registration_opens_at: null,
  registration_closes_at: null,
  is_favourite: false,
  features: [],
  co_communities: [],
  my_roles: [],
  my_permissions: [],
};

const COMMUNITY = {
  id: 'c1',
  owner_id: 'u2',
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
  slug: 'verse',
  name: 'Клуб верлібру',
  summary: 'Поезія без рими',
  description: '',
  category: 'Поезія',
  privacy: 'private',
  members_count: 3,
  my_role: null,
  my_status: null,
  tags: [],
  rules: '',
  language: 'uk',
  avatar_url: null,
  cover_url: null,
};

const page = (items: unknown[]) => ({ items, total: items.length });

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

type Answer = (request: Request) => Response;

function server(answers: Record<string, Answer>) {
  const asked: Request[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
    const request = input instanceof Request ? input : new Request(input);
    asked.push(request.clone());
    const key = `${request.method} ${new URL(request.url).pathname}`;
    const answer = answers[key] ?? (key === 'GET /api/v1/me' ? () => json(200, ME) : undefined);
    return Promise.resolve(
      answer
        ? answer(request)
        : json(404, { error: { code: 'not_found', message: 'Не знайдено.' } }),
    );
  });
  const called = (key: string) =>
    asked.find((request) => `${request.method} ${new URL(request.url).pathname}` === key);
  return { asked, called };
}

function open(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const client = createQueryClient();
  // Signed in from the start: otherwise the page is drawn twice, first in the visitor's frame.
  client.setQueryData(['me'], ME);
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

describe('event times', () => {
  it('reads and writes the clock of the event’s own zone, summer and winter', () => {
    for (const [wall, instant] of [
      ['2030-01-10T17:00', '2030-01-10T15:00:00.000Z'],
      ['2030-07-10T17:00', '2030-07-10T14:00:00.000Z'],
    ] as const) {
      expect(fromWallTime(wall, 'Europe/Kyiv')).toBe(instant);
      expect(toWallTime(instant, 'Europe/Kyiv')).toBe(wall);
    }
    expect(fromWallTime('', 'Europe/Kyiv')).toBeNull();
  });
});

describe('event form values', () => {
  it('turns what was typed into what the API takes', () => {
    const draft = {
      ...draftOf(),
      title: 'Вечір',
      tags: 'поезія, проза, поезія,',
      price: '120,50',
      format: 'online' as const,
      location: 'забуте',
      online_url: ' https://meet.example/x ',
    };
    expect(inputOf(draft)).toMatchObject({
      tags: ['поезія', 'проза'],
      price_minor: 12050,
      location: '',
      online_url: 'https://meet.example/x',
      capacity: null,
      starts_at: null,
      community_id: null,
    });
  });

  it('refuses an end before the start and a link that is not a web address', () => {
    const found = problems({
      ...draftOf(),
      starts: '2030-01-10T17:00',
      ends: '2030-01-10T16:00',
      format: 'online',
      online_url: 'javascript:alert(1)',
    });
    expect(Object.keys(found)).toEqual(['ends_at', 'online_url']);
  });
});

describe('events', () => {
  it('lists upcoming events and asks again for another tab', async () => {
    const api = server({ 'GET /api/v1/events': () => json(200, page([EVENT])) });
    open('/events');
    expect(await screen.findByRole('link', { name: /Зимові читання/ })).toHaveAttribute(
      'href',
      '/events/winter',
    );
    expect(api.called('GET /api/v1/events')?.url).toContain('phase=upcoming');
    await userEvent.click(screen.getByRole('button', { name: 'Мої' }));
    await waitFor(() => {
      expect(api.asked.some((request) => request.url.includes('mine=true'))).toBe(true);
    });
  });

  it('says when there is nothing, and when the list failed', async () => {
    server({ 'GET /api/v1/events': () => json(200, page([])) });
    open('/events');
    expect(await screen.findByText('Тут поки порожньо')).toBeVisible();
  });

  it('offers to retry a failed list', async () => {
    server({
      'GET /api/v1/events': () => json(400, { error: { code: 'bad', message: 'Щось не так.' } }),
    });
    open('/events');
    expect(await screen.findByRole('button', { name: 'Спробувати ще раз' })).toBeVisible();
  });

  it('joins the waiting list of a full event and can leave it', async () => {
    let event: EventItem = { ...EVENT, capacity: 2 };
    const api = server({
      'GET /api/v1/events/winter': () => json(200, event),
      'PUT /api/v1/events/winter/participation': () => {
        event = { ...event, my_status: 'waitlist', waitlist_count: 1 };
        return json(200, event);
      },
      'DELETE /api/v1/events/winter/participation': () => {
        event = { ...event, my_status: null, waitlist_count: 0 };
        return json(200, event);
      },
      'GET /api/v1/events/winter/participants': () => json(200, page([])),
    });
    open('/events/winter');
    await userEvent.click(await screen.findByRole('button', { name: 'Стати в чергу' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Вийти з черги' }));
    expect(await screen.findByRole('button', { name: 'Стати в чергу' })).toBeVisible();
    expect(api.called('DELETE /api/v1/events/winter/participation')).toBeDefined();
  });

  it('explains a hidden or missing event', async () => {
    server({});
    open('/events/nothing');
    expect(await screen.findByText('Такої події немає')).toBeVisible();
  });

  it('publishes a draft from its preview and shows what is missing', async () => {
    const draft: EventItem = {
      ...EVENT,
      status: 'draft',
      can_manage: true,
      my_permissions: ['event.edit', 'event.publish'],
    };
    let attempts = 0;
    server({
      'GET /api/v1/events/winter': () => json(200, draft),
      'POST /api/v1/events/winter/publish': () => {
        attempts += 1;
        return json(422, {
          error: {
            code: 'invalid',
            message: 'Подію ще не можна опублікувати.',
            fields: { starts_at: 'Вкажи початок.' },
          },
        });
      },
    });
    open('/events/winter');
    expect(await screen.findByText('Це чернетка.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Взяти участь' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Опублікувати' }));
    expect(await screen.findByText('Подію ще не можна опублікувати.')).toBeVisible();
    expect(attempts).toBe(1);
  });

  it('saves a new event as a draft and moves to its editor', async () => {
    const created = { ...EVENT, status: 'draft', can_manage: true };
    const api = server({
      'GET /api/v1/communities': () => json(200, page([])),
      'POST /api/v1/events': () => json(201, created),
      'GET /api/v1/events/winter': () => json(200, created),
    });
    const router = open('/events/new');
    await userEvent.type(await screen.findByLabelText('Назва'), 'Зимові читання');
    await userEvent.click(screen.getByRole('button', { name: 'Зберегти чернетку' }));
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/events/winter/edit');
    });
    const sent = (await api.called('POST /api/v1/events')?.json()) as Record<string, unknown>;
    expect(sent).toMatchObject({ title: 'Зимові читання', starts_at: null, privacy: 'public' });
    expect(await screen.findByLabelText('Додати обкладинку')).toBeInTheDocument();
  });

  it('uploads a picture as the raw request body', async () => {
    const own = { ...EVENT, can_manage: true };
    const api = server({
      'GET /api/v1/events/winter': () => json(200, own),
      'GET /api/v1/communities': () => json(200, page([])),
      'POST /api/v1/events/winter/images': () => json(201, { id: 'i1' }),
    });
    open('/events/winter/edit');
    const file = new File(['png'], 'a.png', { type: 'image/png' });
    await userEvent.upload(await screen.findByLabelText('Додати обкладинку'), file);
    await waitFor(() => {
      expect(api.called('POST /api/v1/events/winter/images')).toBeDefined();
    });
    const request = api.called('POST /api/v1/events/winter/images');
    expect(request?.url).toContain('kind=cover');
    expect(request?.headers.get('Content-Type')).toBe('image/png');
    expect(request?.headers.get('X-Requested-With')).toBe('escapism');
    expect(await request?.text()).toBe('png');
  });
});

describe('communities', () => {
  it('shows real communities and events on the community page', async () => {
    server({
      'GET /api/v1/communities': () => json(200, page([COMMUNITY])),
      'GET /api/v1/events': () => json(200, page([EVENT])),
      'GET /api/v1/stories': () => json(200, []),
      'GET /api/v1/works': () => json(200, page([])),
    });
    open('/community');
    expect(await screen.findByRole('link', { name: 'Клуб верлібру' })).toHaveAttribute(
      'href',
      '/communities/verse',
    );
    expect(await screen.findByRole('link', { name: 'Зимові читання' })).toHaveAttribute(
      'href',
      '/events/winter',
    );
    expect(screen.getByRole('button', { name: 'Подати запит: Клуб верлібру' })).toBeVisible();
  });

  it('asks to join a private community and can withdraw', async () => {
    let community: Record<string, unknown> = COMMUNITY;
    server({
      'GET /api/v1/communities/verse': () => json(200, community),
      'GET /api/v1/events': () => json(200, page([])),
      'PUT /api/v1/communities/verse/membership': () => {
        community = { ...community, my_role: 'member', my_status: 'pending' };
        return json(200, community);
      },
    });
    open('/communities/verse');
    await userEvent.click(await screen.findByRole('button', { name: /^Подати запит/ }));
    expect(await screen.findByRole('button', { name: /^Скасувати запит/ })).toBeVisible();
    expect(screen.queryByRole('heading', { name: 'Учасники' })).not.toBeInTheDocument();
  });

  it('lets the owner accept a request', async () => {
    const api = server({
      'GET /api/v1/communities/verse': () =>
        json(200, { ...COMMUNITY, my_role: 'owner', my_status: 'active' }),
      'GET /api/v1/events': () => json(200, page([])),
      'GET /api/v1/communities/verse/members': (request) =>
        json(
          200,
          page(
            request.url.includes('status=pending')
              ? [
                  {
                    user: { alias: 'Ірина', slug: 'iryna', appearance: {} },
                    role: 'member',
                    status: 'pending',
                    joined_at: '2026-12-01T00:00:00Z',
                  },
                ]
              : [],
          ),
        ),
      'PATCH /api/v1/communities/verse/members/iryna': () => json(200, {}),
    });
    open('/communities/verse');
    const requests = await screen.findByRole('region', { name: 'Запити на вступ' });
    await userEvent.click(within(requests).getByRole('button', { name: 'Погодити: Ірина' }));
    await waitFor(() => {
      expect(api.called('PATCH /api/v1/communities/verse/members/iryna')).toBeDefined();
    });
    expect(await api.called('PATCH /api/v1/communities/verse/members/iryna')?.json()).toEqual({
      status: 'active',
    });
  });

  it('offers an invited person to accept', async () => {
    const api = server({
      'GET /api/v1/communities/verse': () =>
        json(200, { ...COMMUNITY, my_role: 'member', my_status: 'invited' }),
      'GET /api/v1/events': () => json(200, page([])),
      'PUT /api/v1/communities/verse/membership': () => json(200, COMMUNITY),
    });
    open('/communities/verse');
    await userEvent.click(await screen.findByRole('button', { name: /^Прийняти запрошення/ }));
    await waitFor(() => {
      expect(api.called('PUT /api/v1/communities/verse/membership')).toBeDefined();
    });
  });
});

describe('registration and favourites', () => {
  it('lets the organiser approve an application', async () => {
    const own: EventItem = {
      ...EVENT,
      can_manage: true,
      my_permissions: ['participants.manage'],
      registration_mode: 'approval',
    };
    const api = server({
      'GET /api/v1/events/winter': () => json(200, own),
      'GET /api/v1/events/winter/participants': () =>
        json(
          200,
          page([
            {
              user: { alias: 'Ірина', slug: 'iryna', appearance: {} },
              status: 'pending',
              joined_at: '2026-12-01T00:00:00Z',
            },
          ]),
        ),
      'PATCH /api/v1/events/winter/participants/iryna': () => json(200, {}),
    });
    open('/events/winter?tab=participants');
    await userEvent.click(await screen.findByRole('button', { name: 'Погодити: Ірина' }));
    await waitFor(() => {
      expect(api.called('PATCH /api/v1/events/winter/participants/iryna')).toBeDefined();
    });
  });

  it('says why one cannot sign up, and keeps the event in favourites', async () => {
    const api = server({
      'GET /api/v1/events/winter': () => json(200, { ...EVENT, registration_open: false }),
      'GET /api/v1/events/winter/participants': () => json(200, page([])),
      'PUT /api/v1/events/winter/favourite': () => json(200, EVENT),
    });
    open('/events/winter');
    expect(await screen.findByText('Запис закрито.')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Взяти участь' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'В обране' }));
    await waitFor(() => {
      expect(api.called('PUT /api/v1/events/winter/favourite')).toBeDefined();
    });
  });
});

describe('event page sections', () => {
  it('has tabs that depend on the type and content of the event', async () => {
    server({
      'GET /api/v1/events/winter': () =>
        json(200, { ...EVENT, type: 'competition', terms: 'Лише нові тексти.' }),
      'GET /api/v1/events/winter/participants': () => json(200, page([])),
    });
    const router = open('/events/winter');
    await userEvent.click(await screen.findByRole('tab', { name: 'Регламент' }));
    expect(screen.getByText('Лише нові тексти.')).toBeVisible();
    expect(screen.queryByRole('tab', { name: 'Галерея' })).not.toBeInTheDocument();
    expect(router.state.location.search).toBe('?tab=terms');
    await userEvent.keyboard('{ArrowRight}');
    expect(await screen.findByText('Поки нікого.')).toBeVisible();
  });
});
