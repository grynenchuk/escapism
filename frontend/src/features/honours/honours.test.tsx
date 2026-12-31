import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { createQueryClient } from '@/app/queryClient';
import { routes } from '@/app/routes';

import { ContestHonours } from './ContestHonours';
import { HonoursSections } from './HonoursSections';
import { ProfileSummary } from './ProfileSummary';
import type { Achievement, Award, Certificate, Decisions, Honours } from './types';
import { climb, percentOf } from './progress';

const achievement = (id: string, title: string, earned: boolean): Achievement => ({
  id,
  title,
  description: 'Опис',
  category: 'words',
  icon: 'feather',
  rarity: 'common',
  earned_at: earned ? '2026-11-05T10:00:00Z' : null,
  meaning: 'Пояснення',
  reward: 20,
  share: 0,
  series: null,
  goal: null,
  progress: [{ metric: 'words', label: 'Слова', value: earned ? 10_000 : 7450, threshold: 10_000 }],
});

const HONOURS: Honours = {
  mine: true,
  hide_locked: false,
  primary_title: null,
  top_award: null,
  awards: [],
  certificates: [],
  next_rank: null,
  titles: [],
  achievements: [achievement('a', 'Перший крок', true), achievement('b', 'Десять тисяч', false)],
  stats: {
    works: 3,
    poems: 2,
    prose: 1,
    words: 7450,
    contests: 1,
    wins: 1,
    awards: 1,
    achievements: 1,
    active_days: 4,
    activity: [{ month: '2026-12', works: 3 }],
  },
};

const AWARD: Award = {
  id: 'w1',
  kind: 'place',
  title: '1 місце',
  description: '',
  contest_title: 'Осінній конкурс',
  contest_slug: 'autumn',
  entry_title: 'Листя',
  nomination: 'Лірика',
  place: 1,
  points: 9,
  issuer: 'Escapism',
  note: '',
  status: 'confirmed',
  created_at: '2026-11-20T10:00:00Z',
  certificate: 'ESC-2026-ABCDEF012345',
};

const CERTIFICATE: Certificate = {
  number: 'ESC-2026-ABCDEF012345',
  status: 'issued',
  heading: 'Диплом переможця',
  line: 'нагороджується',
  recipient: 'Леся',
  title: '1 місце',
  contest_title: 'Осінній конкурс',
  nomination: '',
  entry_title: 'Листя',
  place: '1',
  signer_name: 'Редакція Escapism',
  signer_title: '',
  issued_at: '2026-11-20T10:00:00Z',
  replaced_by: null,
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const missing = () => json(404, { error: { code: 'not_found', message: 'Немає', fields: {} } });

function server(answers: Record<string, () => Response>) {
  const asked: Request[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
    const request = input instanceof Request ? input : new Request(input);
    asked.push(request.clone());
    const key = `${request.method} ${new URL(request.url).pathname}`;
    return Promise.resolve((answers[key] ?? missing)());
  });
  return asked;
}

function open(path: string, element?: React.ReactNode) {
  const router = createMemoryRouter(element ? [{ path: '/', element }] : routes, {
    initialEntries: [path],
  });
  render(
    <QueryClientProvider client={createQueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}

const PROFILE = {
  'GET /api/v1/authors/lesia/honours': () => json(200, HONOURS),
  'GET /api/v1/authors/lesia/awards': () => json(200, [AWARD]),
};

describe('the mark of the creators', () => {
  const mark = {
    id: 't1',
    code: 'escapism_creator',
    name: 'Творець Escapism',
    description: 'Дається раз і назавжди.',
    reason: '',
    kind: 'honorary',
    starts_at: '2026-12-01T00:00:00Z',
    expires_at: null,
    active: true,
    primary: false,
  } as unknown as Honours['titles'][number];
  const other = { ...mark, id: 't2', code: 'poet', name: 'Поет місяця', primary: true };

  it('stays beside whatever title was chosen as the main one', async () => {
    server({
      'GET /api/v1/authors/lesia/honours': () =>
        json(200, { ...HONOURS, titles: [mark, other], primary_title: other }),
    });
    open('/', <ProfileSummary slug="lesia" />);
    expect(await screen.findByText('Творець Escapism')).toBeVisible();
    expect(screen.getByText('Поет місяця')).toBeVisible();
  });

  it('is said once when it is itself the main title', async () => {
    server({
      'GET /api/v1/authors/lesia/honours': () =>
        json(200, { ...HONOURS, titles: [mark], primary_title: mark }),
    });
    open('/', <ProfileSummary slug="lesia" />);
    expect(await screen.findAllByText('Творець Escapism')).toHaveLength(1);
  });
});

describe('honours on an author page', () => {
  it('shows awards with their certificate, achievements with progress, and numbers', async () => {
    server(PROFILE);
    open('/', <HonoursSections slug="lesia" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Сертифікати й нагороди' }));
    await userEvent.click(screen.getByRole('button', { name: new RegExp(AWARD.title) }));
    expect(screen.getByRole('link', { name: /Сертифікат/ })).toHaveAttribute(
      'href',
      '/certificates/ESC-2026-ABCDEF012345',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Закрити' }));
    await userEvent.click(screen.getByRole('button', { name: 'Досягнення' }));
    // The condition waits behind the question mark.
    const ahead = within(screen.getByRole('list', { name: 'Ще не отримані досягнення' }));
    const ask = ahead.getByRole('button', { name: 'Як отримати: Десять тисяч' });
    expect(ahead.getByText('Як отримати: Опис')).not.toBeVisible();
    await userEvent.click(ask);
    expect(ahead.getByText('Як отримати: Опис')).toBeVisible();
    expect(ahead.getByText('Пояснення')).not.toBeVisible();
    await userEvent.click(ask);
    expect(ahead.getByText('Як отримати: Опис')).not.toBeVisible();
    expect(ahead.getByText(/7\s450 \/ 10\s000/)).toBeInTheDocument();
    expect(ahead.getByRole('progressbar')).toHaveValue(74);
    const earned = within(screen.getByRole('list', { name: 'Отримані досягнення' }));
    expect(earned.getByText(/Отримано/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Статистика' }));
    expect(screen.getByRole('heading', { name: 'Статистика' })).toBeInTheDocument();
  });

  it('lets the owner hide what is not earned yet', async () => {
    const asked = server({
      ...PROFILE,
      'PATCH /api/v1/me/honours': () => json(200, { ...HONOURS, hide_locked: true }),
    });
    open('/', <HonoursSections slug="lesia" />);
    await userEvent.click(await screen.findByRole('checkbox', { name: /Не показувати/ }));
    const sent = asked.find((request) => request.method === 'PATCH');
    expect(await sent?.json()).toEqual({ hide_locked: true });
  });

  it('says so when there is nothing yet, and offers visitors no settings', async () => {
    server({
      'GET /api/v1/authors/lesia/honours': () =>
        json(200, { ...HONOURS, mine: false, achievements: [] }),
      'GET /api/v1/authors/lesia/awards': () => json(200, []),
    });
    open('/', <HonoursSections slug="lesia" />);
    expect(await screen.findByText('Досягнень ще немає')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Сертифікати й нагороди' }));
    expect(screen.getByText('Нагород ще немає')).toBeInTheDocument();
  });

  it('shows a certificate that has no award behind it', async () => {
    const given = { ...CERTIFICATE, title: 'Сотня відзнак', contest_title: '' };
    server({
      'GET /api/v1/authors/lesia/honours': () =>
        json(200, { ...HONOURS, mine: false, certificates: [given] }),
      'GET /api/v1/authors/lesia/awards': () => json(200, []),
    });
    open('/', <HonoursSections slug="lesia" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Сертифікати й нагороди' }));
    expect(screen.getByRole('link', { name: /Сотня відзнак/ })).toHaveAttribute(
      'href',
      `/certificates/${given.number}`,
    );
    expect(screen.queryByText('Нагород ще немає')).not.toBeInTheDocument();
  });

  it('offers to retry when loading fails', async () => {
    server({});
    open('/', <HonoursSections slug="lesia" />);
    expect(await screen.findByText('Відзнаки не завантажились')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Спробувати/ })).toBeInTheDocument();
  });
});

describe('certificate check', () => {
  const at = '/certificates/ESC-2026-ABCDEF012345';
  const answer = 'GET /api/v1/certificates/ESC-2026-ABCDEF012345';

  it('confirms a genuine certificate and links to its PDF', async () => {
    server({ [answer]: () => json(200, CERTIFICATE) });
    open(at);
    expect(await screen.findByText('Сертифікат справжній і чинний')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /PDF/ })).toHaveAttribute(
      'href',
      '/api/v1/certificates/ESC-2026-ABCDEF012345/pdf',
    );
  });

  it('warns about a revoked one and offers no file', async () => {
    server({ [answer]: () => json(200, { ...CERTIFICATE, status: 'revoked' }) });
    open(at);
    expect(await screen.findByText('Сертифікат відкликано')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /PDF/ })).not.toBeInTheDocument();
  });

  it('says a number that was never issued is unknown', async () => {
    server({});
    open(at);
    expect(await screen.findByText('Такого сертифіката немає')).toBeInTheDocument();
  });
});

describe('confirming contest results', () => {
  const decisions: Decisions = {
    confirmed_at: null,
    participants: true,
    decisions: [{ entry_id: 'e1', kind: 'place', place: 1, nomination: '', title: '' }],
    entries: [
      {
        id: 'e1',
        title: 'Листя',
        body: 'Рядки',
        author: { alias: 'Остап', slug: 'ostap', appearance: {} },
        status: 'active',
        removed_reason: null,
        mine: false,
        created_at: '2026-11-01T10:00:00Z',
      },
    ],
    history: [],
  };

  it('sends what the curator chose, and nothing before they confirm', async () => {
    const asked = server({
      'GET /api/v1/contests/autumn/awards': () => json(200, []),
      'GET /api/v1/contests/autumn/decisions': () => json(200, decisions),
      'POST /api/v1/contests/autumn/confirm': () => new Response(null, { status: 204 }),
    });
    open('/', <ContestHonours slug="autumn" canManage />);
    await userEvent.click(await screen.findByRole('button', { name: 'Обрати переможців' }));
    expect(asked.some((request) => request.method === 'POST')).toBe(false);
    await userEvent.click(screen.getByRole('button', { name: 'Підтвердити й опублікувати' }));
    const sent = asked.find((request) => request.method === 'POST');
    expect(await sent?.json()).toEqual({
      decisions: [{ entry_id: 'e1', kind: 'place', place: 1, nomination: '', title: '' }],
      participants: true,
      reason: '',
    });
  });

  it('gives others no way to confirm', () => {
    const asked = server({ 'GET /api/v1/contests/autumn/awards': () => json(200, []) });
    open('/', <ContestHonours slug="autumn" canManage={false} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(asked.some((request) => request.url.includes('decisions'))).toBe(false);
  });
});

describe('the way to a goal', () => {
  it('gives a ladder one place: its next step, or the highest when all are earned', () => {
    const step = (id: string, goal: number, earned: boolean, series = 'works') => ({
      ...achievement(id, id, earned),
      series,
      goal,
    });
    const rungs = climb([
      step('hundred', 100, false),
      step('ten', 10, true),
      step('fifty', 50, false),
      achievement('alone', 'Окреме', false),
      step('three', 3, true, 'streak'),
      step('seven', 7, true, 'streak'),
    ]);
    expect(rungs.map(({ item }) => item.id)).toEqual(['fifty', 'alone', 'seven']);
    expect(rungs[0]?.ladder.map((item) => item.id)).toEqual(['ten', 'fifty', 'hundred']);
  });

  it('weighs every condition the same and counts nothing past its goal', () => {
    const step = (value: number, threshold: number) => ({
      metric: 'works',
      label: 'Твори',
      value,
      threshold,
    });
    expect(percentOf([step(80, 50), step(0, 10)])).toBe(50);
    expect(percentOf([step(2, 3)])).toBe(66);
    expect(percentOf([])).toBe(0);
  });
});
