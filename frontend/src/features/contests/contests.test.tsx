import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { createQueryClient } from '@/app/queryClient';
import { routes } from '@/app/routes';

import { changesOf, draftOf, problems } from './form';
import { formatDate, timeLeft } from './labels';
import { Stages } from './Stages';
import type { Contest, Entry } from './types';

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

const author = { alias: 'Остап', slug: 'ostap', appearance: {} };

const CONTEST: Contest = {
  id: 'k1',
  slug: 'autumn',
  title: 'Осінній конкурс',
  description: 'Вірші про осінь.',
  status: 'published',
  phase: 'voting',
  curator: author,
  curator_id: 'u2',
  results_confirmed_at: null,
  submissions_open_at: '2030-01-01T10:00:00Z',
  submissions_close_at: '2030-01-10T10:00:00Z',
  voting_close_at: '2030-01-20T10:00:00Z',
  points_first: 3,
  points_second: 2,
  points_third: 1,
  max_entries_per_author: 1,
  max_participants: null,
  entries_count: 3,
  my_entries_count: 1,
  my_ballot: null,
  can_manage: false,
  can_offer_to_judge: false,
  scope: 'followers',
  community: null,
  category: null,
  rules: '',
  requirements: '',
  nominations: [],
  judging: 'readers',
  criteria: [],
  judges_per_entry: null,
  anonymous: true,
  held_at: null,
  results_announce_at: null,
  results_visibility: 'public',
  results_announced: false,
  participants_count: 2,
  enter_block: 'closed',
  can_vote: true,
  judge_status: null,
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
};

const entry = (id: string, title: string, mine = false): Entry => ({
  id,
  title,
  body: `Рядки вірша «${title}»`,
  author,
  status: 'active',
  removed_reason: null,
  mine,
  created_at: '2026-12-01T00:00:00Z',
});

const ENTRIES = [entry('a', 'Листя'), entry('b', 'Дощ'), entry('mine', 'Мій', true)];
const page = (items: unknown[]) => ({ items, total: items.length });

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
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
      answer?.() ?? json(404, { error: { code: 'not_found', message: 'Немає', fields: {} } }),
    );
  });
  return asked;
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
  return router;
}

describe('contest form', () => {
  it('requires falling points and dates in order', () => {
    const draft = {
      ...draftOf(),
      title: 'Конкурс',
      points_second: '3',
      submissions_open_at: '2030-01-02T10:00',
      submissions_close_at: '2030-01-01T10:00',
    };
    expect(Object.keys(problems(draft))).toEqual(['points_first', 'submissions_close_at']);
  });

  it('sends only what was changed', () => {
    const before = draftOf(CONTEST);
    expect(changesOf(before, { ...before, title: 'Нова назва' })).toEqual({ title: 'Нова назва' });
  });

  it('says how long is left', () => {
    const at = Date.parse('2030-01-19T09:00:00Z');
    expect(timeLeft(CONTEST, at)).toBe('Ще 25 годин');
  });
});

describe('contest stages', () => {
  it('shows the opening date after submissions have started', () => {
    const { container } = render(<Stages contest={CONTEST} />);
    expect(container.textContent).toContain(formatDate(CONTEST.submissions_open_at));
  });
});

describe('voting', () => {
  it('casts one final ballot with a place for each poem of others', async () => {
    const asked = server({
      'GET /api/v1/contests/autumn': () => json(200, CONTEST),
      'GET /api/v1/contests/autumn/entries': () => json(200, page(ENTRIES)),
      'PUT /api/v1/contests/autumn/ballot': () => json(200, CONTEST),
    });
    open('/contests/autumn');
    const vote = await screen.findByRole('button', { name: 'Проголосувати' });
    expect(screen.queryByRole('group', { name: 'Місце для «Мій»' })).not.toBeInTheDocument();
    const rain = within(screen.getByRole('group', { name: 'Місце для «Дощ»' }));
    const leaves = within(screen.getByRole('group', { name: 'Місце для «Листя»' }));
    await userEvent.click(rain.getByRole('button', { name: '1 місце' }));
    expect(vote).toBeDisabled();
    await userEvent.click(leaves.getByRole('button', { name: '2 місце' }));
    await userEvent.click(vote);
    await userEvent.click(screen.getByRole('button', { name: 'Так, подати' }));
    await waitFor(() => {
      expect(asked.some((request) => request.method === 'PUT')).toBe(true);
    });
    const sent = asked.find((request) => request.method === 'PUT');
    expect(await sent?.json()).toEqual({ first: 'b', second: 'a', third: null });
  });
});

describe('submissions and results', () => {
  it('adds a poem from the card link', async () => {
    const open_ = {
      ...CONTEST,
      phase: 'submissions' as const,
      my_entries_count: 0,
      enter_block: null,
      can_vote: false,
    };
    const asked = server({
      'GET /api/v1/contests/autumn': () => json(200, open_),
      'GET /api/v1/contests/autumn/entries': () => json(200, page([])),
      'POST /api/v1/contests/autumn/entries': () => json(201, entry('n', 'Туман', true)),
    });
    open('/contests/autumn?add=1');
    await userEvent.type(await screen.findByLabelText('Назва вірша'), 'Туман');
    await userEvent.click(screen.getByRole('button', { name: 'Подати вірш' }));
    expect(screen.getByText('Додай текст вірша.')).toBeVisible();
    await userEvent.type(screen.getByLabelText('Текст'), 'Біло');
    await userEvent.click(screen.getByRole('button', { name: 'Подати вірш' }));
    await waitFor(() => {
      expect(asked.some((request) => request.method === 'POST')).toBe(true);
    });
  });

  it('keeps the poems of others sealed until submissions close', async () => {
    server({
      'GET /api/v1/contests/autumn': () =>
        json(200, { ...CONTEST, phase: 'submissions', can_vote: false }),
      'GET /api/v1/contests/autumn/entries': () => json(200, page([entry('mine', 'Мій', true)])),
    });
    open('/contests/autumn');
    expect(await screen.findByText('3 вірші вже чекають на читачів')).toBeVisible();
    const own = within(screen.getByRole('list', { name: 'Твої вірші' }));
    expect(own.getByRole('heading', { name: 'Мій' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Проголосувати' })).not.toBeInTheDocument();
  });

  it('shows the winners once the contest is finished', async () => {
    server({
      'GET /api/v1/contests/autumn': () =>
        json(200, { ...CONTEST, phase: 'finished', can_vote: false, results_announced: true }),
      'GET /api/v1/contests/autumn/entries': () => json(200, page(ENTRIES)),
      'GET /api/v1/contests/autumn/results': () =>
        json(200, {
          ballots_count: 4,
          items: [
            { place: 1, points: 9, first_places: 3, second_places: 0, entry: ENTRIES[0] },
            { place: null, points: 0, first_places: 0, second_places: 0, entry: ENTRIES[1] },
          ],
        }),
    });
    open('/contests/autumn');
    expect(await screen.findByText('1 місце')).toBeVisible();
    expect(screen.getByText('9 балів')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Проголосувати' })).not.toBeInTheDocument();
  });
});

describe('jury', () => {
  const DRAFT: Contest = {
    ...CONTEST,
    status: 'draft',
    phase: 'upcoming',
    judging: 'jury',
    can_manage: true,
    can_vote: false,
  };
  const judge = (slug: string, alias: string, status: string) => ({
    judge: { slug, alias, appearance: {} },
    status,
    competences: [],
    assigned: null,
    scored: null,
  });

  it('does not offer those already invited and drops an old refusal when one types', async () => {
    server({
      'GET /api/v1/contests/autumn': () => json(200, DRAFT),
      'GET /api/v1/contests/autumn/judges': () => json(200, [judge('ihor', 'Ігор', 'invited')]),
      'GET /api/v1/people': () =>
        json(200, [
          { slug: 'ihor', alias: 'Ігор', appearance: {} },
          { slug: 'iryna', alias: 'Ірина', appearance: { premium: '1' } },
        ]),
      'POST /api/v1/contests/autumn/judges': () =>
        json(409, {
          error: { code: 'duplicate', message: 'Цю людину вже запрошено.', fields: {} },
        }),
    });
    open('/contests/autumn');
    const search = await screen.findByLabelText('Запросити суддю');
    await userEvent.type(search, 'іри');
    const invite = await screen.findByRole('button', { name: 'Запросити: Ірина' });
    expect(screen.queryByRole('button', { name: 'Запросити: Ігор' })).not.toBeInTheDocument();
    expect(within(invite).getByRole('img', { name: 'Преміум' })).toBeInTheDocument();
    await userEvent.click(invite);
    expect(await screen.findByText('Цю людину вже запрошено.')).toBeVisible();
    await userEvent.type(search, 'н');
    await waitFor(() => {
      expect(screen.queryByText('Цю людину вже запрошено.')).not.toBeInTheDocument();
    });
  });

  it('lets a Premium holder ask to judge', async () => {
    const asked = server({
      'GET /api/v1/contests/autumn': () =>
        json(200, {
          ...CONTEST,
          judging: 'jury',
          phase: 'submissions',
          can_vote: false,
          can_offer_to_judge: true,
        }),
      'GET /api/v1/contests/autumn/judges': () => json(200, []),
      'GET /api/v1/contests/autumn/entries': () => json(200, page([])),
      'POST /api/v1/contests/autumn/judges/me': () => new Response(null, { status: 204 }),
    });
    open('/contests/autumn');
    await userEvent.click(await screen.findByRole('button', { name: 'Подати заявку в судді' }));
    await waitFor(() => {
      expect(asked.some((request) => request.method === 'POST')).toBe(true);
    });
  });
});

describe('long poems', () => {
  it('stay folded and open in a reader that leads to the others', async () => {
    const long = { ...ENTRIES[0], body: Array.from({ length: 80 }, () => 'Рядок').join('\n') };
    server({
      'GET /api/v1/contests/autumn': () => json(200, CONTEST),
      'GET /api/v1/contests/autumn/entries': () => json(200, page([long, ENTRIES[1]])),
    });
    open('/contests/autumn');
    await userEvent.click(await screen.findByRole('button', { name: 'Читати повністю' }));
    const reader = within(screen.getByRole('dialog', { name: 'Вірш 1 з 2' }));
    expect(reader.getByRole('group', { name: 'Місце для «Листя»' })).toBeInTheDocument();
    await userEvent.click(reader.getByRole('button', { name: 'Наступний вірш' }));
    expect(screen.getByRole('dialog', { name: 'Вірш 2 з 2' })).toBeInTheDocument();
  });
});
