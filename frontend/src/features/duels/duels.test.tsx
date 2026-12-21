import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it, vi } from 'vitest';

import { createQueryClient } from '@/app/queryClient';
import { routes } from '@/app/routes';

import type { Duel } from './api';

const ada = { alias: 'Ада', slug: 'ada', appearance: {} };
const bohdan = { alias: 'Богдан', slug: 'bohdan', appearance: {} };

const DUEL: Duel = {
  id: 'd1',
  theme: 'Перший сніг',
  message: '',
  phase: 'pending',
  writing_days: 3,
  challenger: ada,
  opponent: bohdan,
  created_at: '2030-01-01T10:00:00Z',
  respond_by: '2030-01-04T10:00:00Z',
  writing_close_at: null,
  voting_close_at: null,
  submitted: [],
  texts: [],
  my_role: 'opponent',
  my_vote: null,
  can_vote: false,
  can_moderate: false,
  votes: null,
  outcome: null,
  winner: null,
  min_votes: 3,
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function open(duel: Duel) {
  const asked: Request[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
    const request = input instanceof Request ? input : new Request(input);
    asked.push(request.clone());
    const path = new URL(request.url).pathname;
    return Promise.resolve(
      path.startsWith('/api/v1/duels/d1')
        ? json(200, duel)
        : json(404, { error: { code: 'not_found', message: 'Немає', fields: {} } }),
    );
  });
  render(
    <QueryClientProvider client={createQueryClient()}>
      <RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/duels/d1'] })} />
    </QueryClientProvider>,
  );
  return asked;
}

const sentTo = (asked: Request[], end: string) =>
  asked.find((request) => new URL(request.url).pathname.endsWith(end));

describe('a duel', () => {
  it('lets the one who is called accept', async () => {
    const asked = open(DUEL);
    await userEvent.click(await screen.findByRole('button', { name: 'Прийняти виклик' }));
    expect(sentTo(asked, '/accept')?.method).toBe('POST');
  });

  it('takes a text while writing and says who has written', async () => {
    const asked = open({ ...DUEL, phase: 'writing', submitted: ['ada'] });
    expect(await screen.findByText(/Ада:/)).toHaveTextContent('текст подано');
    await userEvent.type(screen.getByRole('textbox', { name: 'Назва' }), 'Сніг');
    await userEvent.type(screen.getByRole('textbox', { name: 'Текст' }), 'Білий тихий перший сніг');
    await userEvent.click(screen.getByRole('button', { name: 'Подати текст' }));
    expect(await sentTo(asked, '/text')?.json()).toEqual({
      title: 'Сніг',
      body: 'Білий тихий перший сніг',
    });
  });

  it('offers a reader one vote per text', async () => {
    const texts = [
      { author_slug: 'ada', title: 'Зима', body: 'Рядки' },
      { author_slug: 'bohdan', title: 'Сніг', body: 'Інші рядки' },
    ];
    const asked = open({ ...DUEL, phase: 'voting', my_role: null, can_vote: true, texts });
    await userEvent.click(await screen.findByRole('button', { name: 'Голосую за: Богдан' }));
    expect(await sentTo(asked, '/vote')?.json()).toEqual({ author_slug: 'bohdan' });
  });

  it('shows the result and no way to vote when it is over', async () => {
    open({
      ...DUEL,
      phase: 'finished',
      my_role: null,
      outcome: 'win',
      winner: 'ada',
      votes: { ada: 3, bohdan: 1 },
      texts: [{ author_slug: 'ada', title: 'Зима', body: 'Рядки' }],
    });
    expect(await screen.findByText('Перемога: Ада')).toBeInTheDocument();
    expect(screen.getByText(/голосів: 3/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Голосую/ })).not.toBeInTheDocument();
  });
});
