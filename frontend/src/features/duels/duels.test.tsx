import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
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
  stake: 0,
  phase: 'pending',
  writing_days: 3,
  team_size: 1,
  challenger: ada,
  opponent: bohdan,
  members: [
    { author: ada, side: 'challenger', captain: true, accepted: true },
    { author: bohdan, side: 'opponent', captain: true, accepted: false },
  ],
  created_at: '2030-01-01T10:00:00Z',
  respond_by: '2030-01-04T10:00:00Z',
  writing_close_at: null,
  voting_close_at: null,
  submitted: [],
  texts: [],
  my_role: 'opponent',
  can_answer: true,
  can_gather: false,
  my_vote: null,
  can_vote: false,
  can_edit: false,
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

const ME = { alias: 'Богдан', slug: 'bohdan', appearance: {}, permissions: [], roles: [] };

function open(duel: Duel, me: object | null = null) {
  const asked: Request[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
    const request = input instanceof Request ? input : new Request(input);
    asked.push(request.clone());
    const path = new URL(request.url).pathname;
    return Promise.resolve(
      path.startsWith('/api/v1/duels/d1')
        ? json(200, duel)
        : me && path === '/api/v1/me'
          ? json(200, me)
          : json(404, { error: { code: 'not_found', message: 'Немає', fields: {} } }),
    );
  });
  // Known from the start, so that the page around the duel is not drawn twice.
  const client = createQueryClient();
  client.setQueryData(['me'], me);
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={createMemoryRouter(routes, { initialEntries: ['/duels/d1'] })} />
    </QueryClientProvider>,
  );
  return asked;
}

const sentTo = (asked: Request[], end: string) =>
  asked.find((request) => new URL(request.url).pathname.endsWith(end));

describe('a duel', () => {
  it('lets the one who is called accept', async () => {
    const asked = open(DUEL, ME);
    await userEvent.type(await screen.findByLabelText('Текст'), 'Зима прийшла вночі');
    await userEvent.click(screen.getByRole('button', { name: 'Надіслати відповідь' }));
    expect(await sentTo(asked, '/accept')?.json()).toEqual({
      teammates: [],
      title: '',
      body: 'Зима прийшла вночі',
    });
  });

  it('asks the captain who is called for a team', async () => {
    const chris = { alias: 'Христя', slug: 'chrystia', appearance: {} };
    const members: Duel['members'] = [
      ...DUEL.members,
      { author: chris, side: 'challenger', captain: false, accepted: true },
    ];
    const asked = open({ ...DUEL, team_size: 2, members }, ME);
    await userEvent.type(
      await screen.findByRole('textbox', { name: 'Хто у твоїй команді' }),
      '@danylo',
    );
    await userEvent.click(screen.getByRole('button', { name: 'Прийняти виклик' }));
    expect(await sentTo(asked, '/accept')?.json()).toEqual({
      teammates: ['danylo'],
      title: '',
      body: '',
    });
  });

  it('gives a vote to a whole team', async () => {
    const chris = { alias: 'Христя', slug: 'chrystia', appearance: {} };
    const members: Duel['members'] = [
      ...DUEL.members,
      { author: chris, side: 'opponent', captain: false, accepted: true },
    ];
    const texts = [{ author_slug: 'chrystia', title: 'Лід', body: 'Рядки' }];
    const asked = open({
      ...DUEL,
      team_size: 2,
      members,
      phase: 'voting',
      my_role: null,
      can_vote: true,
      texts,
      submitted: ['chrystia'],
    });
    await userEvent.click(
      await screen.findByRole('button', { name: 'Голосую за команду: Богдан' }),
    );
    expect(await sentTo(asked, '/vote')?.json()).toEqual({ author_slug: 'bohdan' });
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

  it('leads from one text to the other on a narrow screen', async () => {
    const texts = [
      { author_slug: 'ada', title: 'Зима', body: 'Рядки' },
      { author_slug: 'bohdan', title: 'Сніг', body: 'Інші рядки' },
    ];
    open({ ...DUEL, phase: 'voting', my_role: null, can_vote: true, texts });
    await userEvent.click(await screen.findByRole('button', { name: /Читати ще: Богдан/ }));
    const tabs = screen.getByRole('group', { name: 'Чий текст читати' });
    expect(within(tabs).getByRole('button', { name: 'Богдан' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('says who is ahead while the voting goes on, and lets a member rewrite', async () => {
    const texts = [{ author_slug: 'bohdan', title: 'Сніг', body: 'Старі рядки' }];
    const asked = open(
      { ...DUEL, phase: 'voting', can_edit: true, votes: { ada: 0, bohdan: 0 }, texts },
      ME,
    );
    expect(await screen.findByText('Голосів ще немає')).toBeInTheDocument();
    await userEvent.click(await screen.findByRole('button', { name: 'Змінити свій текст' }));
    await userEvent.click(screen.getByRole('button', { name: 'Зберегти зміни' }));
    expect(await sentTo(asked, '/text')?.json()).toEqual({ title: 'Сніг', body: 'Старі рядки' });
  });

  it('names the leader', async () => {
    open({ ...DUEL, phase: 'voting', my_role: null, votes: { ada: 1, bohdan: 4 } });
    expect(await screen.findByText('Веде Богдан · 5 голосів')).toBeInTheDocument();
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
      submitted: ['ada'],
    });
    expect(await screen.findByText('Перемога: Ада')).toBeInTheDocument();
    expect(screen.getByLabelText('Ада: 3')).toBeInTheDocument();
    expect(screen.getByText('4 голоси')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Голосую/ })).not.toBeInTheDocument();
  });
});
