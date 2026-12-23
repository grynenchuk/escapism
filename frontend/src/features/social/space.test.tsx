import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import type { RichFieldElement } from '@/shared/components/RichField';
import { createQueryClient } from '@/app/queryClient';
import { routes } from '@/app/routes';
import type { EventItem } from '@/features/events/types';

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

const OSTAP = { alias: 'Остап', slug: 'ostap', appearance: {} };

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
  privacy: 'public',
  members_count: 3,
  my_role: 'member',
  my_status: 'active',
  tags: [],
  rules: '',
  language: 'uk',
  avatar_url: null,
  cover_url: null,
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
  description: '',
  category: '',
  tags: [],
  type: 'meetup',
  status: 'published',
  privacy: 'public',
  starts_at: '2030-01-10T15:00:00Z',
  ends_at: '2030-01-10T17:00:00Z',
  timezone: 'Europe/Kyiv',
  format: 'offline',
  location: 'Київ',
  online_url: null,
  capacity: null,
  terms: '',
  price_minor: null,
  currency: 'UAH',
  phase: 'upcoming',
  participants_count: 2,
  waitlist_count: 0,
  my_status: null,
  can_manage: false,
  organizer: OSTAP,
  community: null,
  cover_url: null,
  images: [],
  registration_mode: 'open',
  registration_opens_at: null,
  registration_closes_at: null,
  is_favourite: false,
  features: ['discussion'],
  co_communities: [],
  my_roles: [],
  my_permissions: [],
};

const POST = {
  id: 'p1',
  kind: 'announcement',
  title: 'Зустрічаємось у суботу',
  body: 'Приносьте вірші.',
  status: 'published',
  created_at: '2026-12-20T10:00:00Z',
  published_at: '2026-12-20T10:00:00Z',
  edited_at: null,
  pinned: true,
  author: OSTAP,
  parent_id: null,
  root_id: null,
  reply_to: null,
  community: { id: 'c1', slug: 'verse', name: 'Клуб верлібру' },
  event: null,
  work: null,
  quote: null,
  topic: null,
  link_url: null,
  media: [],
  tags: [],
  mentions: [],
  like_count: 2,
  reactions: { love: 2 },
  my_reaction: null,
  reply_count: 0,
  liked: false,
  mine: false,
  can_delete: false,
  can_pin: false,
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

const empty = () => json(200, { items: [], total: 0, next: null });
const feed = () => json(200, { items: [POST], next: null });

describe('posts of a community', () => {
  const answers = {
    'GET /api/v1/communities/verse': () => json(200, COMMUNITY),
    'GET /api/v1/communities/verse/posts': feed,
    'GET /api/v1/communities/verse/members': empty,
    'GET /api/v1/events': empty,
    'GET /api/v1/me/posts': empty,
  };

  it('marks the text, makes a link with its own words and shows the post before sending', async () => {
    const called = server({
      ...answers,
      'POST /api/v1/posts': () => json(201, { ...POST, id: 'p2', mine: true }),
    });
    open('/communities/verse');
    const user = userEvent.setup();
    const field = await screen.findByRole<RichFieldElement>('textbox', { name: 'Допис' });

    await user.type(field, 'Підтримати #OWL ');
    field.setSelectionRange(0, 10);
    await user.click(await screen.findByRole('button', { name: 'Посилання в тексті' }));
    await user.type(
      screen.getByRole('textbox', { name: 'Адреса посилання' }),
      'javascript:1{Enter}',
    );
    expect(screen.getByRole('alert')).toBeInTheDocument();
    await user.clear(screen.getByRole('textbox', { name: 'Адреса посилання' }));
    await user.type(screen.getByRole('textbox', { name: 'Адреса посилання' }), 't.me/owl{Enter}');
    expect(field.value).toBe('[Підтримати](https://t.me/owl) #OWL ');
    // Enter in the address did not send the post.
    expect(called('POST /api/v1/posts')).toBeUndefined();

    await user.click(screen.getByRole('button', { name: 'Перегляд' }));
    const look = within(screen.getByRole('region', { name: 'Перегляд допису' }));
    expect(look.getByRole('link', { name: 'Підтримати' })).toHaveAttribute(
      'href',
      'https://t.me/owl',
    );
    expect(look.getByRole('link', { name: '#OWL' })).toHaveAttribute(
      'href',
      '/discussions?tag=owl',
    );
    await user.click(screen.getByRole('button', { name: 'Редагувати' }));
    expect(field).toBeVisible();
  });

  it('lets a member write into the community, and react', async () => {
    const called = server({
      ...answers,
      'POST /api/v1/posts': () => json(201, { ...POST, id: 'p2', mine: true }),
      'PUT /api/v1/posts/p1/reaction': () => json(204, null),
    });
    open('/communities/verse');
    const user = userEvent.setup();

    expect(await screen.findByText('Зустрічаємось у суботу')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Оголошення' })).not.toBeInTheDocument();

    await user.type(screen.getByRole('textbox', { name: 'Допис' }), 'Я буду');
    await user.click(screen.getByRole('button', { name: 'Опублікувати' }));
    await waitFor(() => {
      expect(called('POST /api/v1/posts')).toBeDefined();
    });
    expect(await called('POST /api/v1/posts')?.json()).toEqual({
      body: 'Я буду',
      community: 'verse',
      kind: 'post',
      status: 'published',
    });

    await user.click(screen.getByRole('button', { name: 'Чудово: 2' }));
    await waitFor(() => {
      expect(called('PUT /api/v1/posts/p1/reaction')).toBeDefined();
    });
    expect(screen.getByRole('button', { name: 'Чудово: 3' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('offers no field to someone who is not a member', async () => {
    server({
      ...answers,
      'GET /api/v1/communities/verse': () =>
        json(200, { ...COMMUNITY, my_role: null, my_status: null }),
    });
    open('/communities/verse');
    expect(await screen.findByText('Писати тут можуть учасники спільноти.')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Допис' })).not.toBeInTheDocument();
  });
});

describe('the team of an event', () => {
  it('asks the invited person and sends their answer', async () => {
    const called = server({
      'GET /api/v1/events/winter': () =>
        json(200, { ...EVENT, my_roles: [{ role: 'jury', status: 'invited' }] }),
      'PUT /api/v1/events/winter/team/me': () => json(200, {}),
    });
    open('/events/winter');
    const user = userEvent.setup();

    await user.click(await screen.findByRole('button', { name: 'Прийняти роль' }));
    await waitFor(() => {
      expect(called('PUT /api/v1/events/winter/team/me')).toBeDefined();
    });
    expect(await called('PUT /api/v1/events/winter/team/me')?.json()).toEqual({
      role: 'jury',
      accept: true,
    });
  });

  it('lets the organizer invite below their rank and take a role away', async () => {
    const called = server({
      'GET /api/v1/events/winter': () =>
        json(200, {
          ...EVENT,
          my_roles: [{ role: 'organizer', status: 'accepted' }],
          my_permissions: ['team.manage', 'announce'],
        }),
      'GET /api/v1/events/winter/team': () =>
        json(200, [
          {
            user: OSTAP,
            role: 'moderator',
            status: 'accepted',
            scopes: [],
            extra_permissions: [],
          },
        ]),
      'DELETE /api/v1/events/winter/team/ostap/moderator': () => json(204, null),
    });
    open('/events/winter?tab=team');
    const user = userEvent.setup();

    const roles = await screen.findByRole('combobox', { name: 'Роль' });
    expect(roles).not.toHaveTextContent('Організатор');
    expect(screen.queryByRole('heading', { name: 'Передача власності' })).not.toBeInTheDocument();

    await user.click(await screen.findByRole('button', { name: 'Прибрати: Остап, модератор' }));
    await waitFor(() => {
      expect(called('DELETE /api/v1/events/winter/team/ostap/moderator')).toBeDefined();
    });
  });

  it('shows no team tab and no writing to an outsider', async () => {
    server({
      'GET /api/v1/events/winter': () => json(200, EVENT),
      'GET /api/v1/events/winter/posts': () => json(200, { items: [], next: null }),
    });
    open('/events/winter?tab=discussion');
    expect(
      await screen.findByText('Писати тут можуть учасники події та її команда.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Команда' })).not.toBeInTheDocument();
  });
});
