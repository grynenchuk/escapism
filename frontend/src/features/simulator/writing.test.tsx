import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createQueryClient } from '@/app/queryClient';

import type { Simulator } from './api';
import { Game } from './Game';

const GAME: Simulator = {
  version: 4,
  message: 'Новий тиждень.',
  character: {
    name: 'Ліна',
    nickname: 'Нічна сова',
    job: '',
    story: '',
    gender: 'female',
    direction: 'poetry',
    city: '',
    style: '',
    goal: '',
    avatar_index: 0,
  },
  stats: {
    week: 3,
    hours: 20,
    inspiration: 70,
    money: 2500,
    reputation: 0,
    followers: 0,
    skill: 10,
    charisma: 10,
  },
  actions: [
    {
      id: 'write',
      name: 'Писати',
      description: '',
      time: 4,
      inspiration: -13,
      money: 0,
      skill: 2,
      done: 0,
      limit: 2,
      blocked: null,
    },
  ],
  event: { title: 'Прогулянка', text: '', done: true, choices: [] },
  topic: 'Дорога додому',
};

function show(game: Simulator) {
  const works: object[] = [];
  const moves: unknown[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const request = input as Request;
    let answer: unknown = { items: [...works], total: works.length };
    if (request.url.endsWith('/moves')) {
      const move = (await request.json()) as { title: string; body: string; sheet: string };
      moves.push(move);
      const { title, body, sheet } = move;
      works.unshift({ id: 1, title, body, sheet, quality: 60, week: 3 });
      answer = game;
    }
    return new Response(JSON.stringify(answer), {
      headers: { 'Content-Type': 'application/json' },
    });
  });
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Game game={game} />
    </QueryClientProvider>,
  );
  return moves;
}

describe('writing in the simulator', () => {
  beforeEach(() => {
    // jsdom does not lay pages out, so it has nothing to scroll.
    Element.prototype.scrollIntoView = vi.fn();
  });

  it('opens on the sheet of the theme and keeps the text when the sheet is changed', async () => {
    const user = userEvent.setup();
    show(GAME);
    await user.click(screen.getByRole('button', { name: 'Сісти писати' }));
    expect(screen.getByRole('radio', { name: 'Потяг' })).toBeChecked();

    await user.type(screen.getByLabelText(/Твій текст/), 'Перший рядок');
    await user.click(screen.getByRole('radio', { name: 'Лист' }));
    expect(screen.getByLabelText(/Твій текст/)).toHaveValue('Перший рядок');
    expect(screen.getByText('1 рядок · 2 слова')).toBeInTheDocument();
  });

  it('saves the text and shows it open among the works', async () => {
    const user = userEvent.setup();
    const moves = show(GAME);
    await user.click(screen.getByRole('button', { name: 'Сісти писати' }));
    await user.click(screen.getByRole('radio', { name: 'Тиша' }));
    await user.type(screen.getByLabelText('Назва твору'), 'Вокзал');
    await user.type(screen.getByLabelText(/Твій текст/), 'Перший рядок');
    await user.click(screen.getByRole('button', { name: 'Зберегти твір' }));

    const work = await screen.findByRole('group');
    expect(work).toHaveAttribute('open');
    expect(within(work).getByText('Вокзал')).toBeInTheDocument();
    // It is read on the paper it was written on, not on the one of the theme.
    expect(
      within(work).getByText('Перший рядок', { selector: 'p' }).closest('[data-mood]'),
    ).toHaveAttribute('data-mood', 'silence');
    expect(moves).toMatchObject([
      { action: 'write', title: 'Вокзал', body: 'Перший рядок', sheet: 'silence' },
    ]);
  });

  it('says why writing is not possible now', () => {
    const blocked = GAME.actions.map((action) => ({ ...action, blocked: 'Бракує часу' }));
    show({ ...GAME, actions: blocked });
    expect(screen.getByRole('button', { name: 'Сісти писати' })).toBeDisabled();
    expect(screen.getByText(/Бракує часу/)).toBeInTheDocument();
  });
});
