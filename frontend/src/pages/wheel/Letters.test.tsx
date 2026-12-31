import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import type { LetterDraw } from '@/features/economy/api';

import { Letters } from './Letters';
import { LETTERS, lettersOfDay } from './letter-texts';

const RESET = '2027-01-01T00:00:00+02:00';
const TODAY = lettersOfDay(RESET);
const PICKED = TODAY[2]?.title ?? '';
const OTHER = TODAY[8]?.title ?? '';

const WIN = { envelope: 2, code: 'letter15', amount: 15, item_name: null };

function show(draw: LetterDraw) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Letters draw={draw} nextReset={RESET} />
    </QueryClientProvider>,
  );
}

it('opens the picked envelope once and shows the verse and the win', async () => {
  const fetch = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(() =>
      Promise.resolve(
        new Response(JSON.stringify(WIN), { headers: { 'Content-Type': 'application/json' } }),
      ),
    );
  const user = userEvent.setup();
  show({ available: true, opened: null, prizes: [] });
  await user.click(screen.getByRole('button', { name: PICKED }));
  const letter = await screen.findByRole('dialog', { name: PICKED });
  expect(letter).toHaveTextContent(TODAY[2]?.lines[0] ?? '');
  expect(letter).toHaveTextContent('+15 Іскорок');
  await user.click(screen.getByRole('button', { name: 'Закрити лист' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByRole('button', { name: OTHER })).toBeDisabled();
  expect(fetch).toHaveBeenCalledTimes(1);
});

it('lets the letter opened earlier today be read again, and no other', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch');
  show({ available: false, opened: WIN, prizes: [] });
  expect(screen.getByRole('button', { name: OTHER })).toBeDisabled();
  await userEvent.click(screen.getByRole('button', { name: new RegExp(PICKED) }));
  expect(screen.getByRole('dialog')).toHaveTextContent('+15 Іскорок');
  expect(fetch).not.toHaveBeenCalled();
});

it('holds a year of letters and gives the next nine every day', () => {
  expect(LETTERS).toHaveLength(365);
  expect(new Set(LETTERS.map((letter) => letter.title)).size).toBe(365);
  expect(LETTERS.every((letter) => letter.lines.length >= 4 && letter.from !== '')).toBe(true);
  const next = lettersOfDay('2027-01-02T00:00:00+02:00');
  expect(LETTERS.indexOf(next[0] as (typeof LETTERS)[number])).toBe(
    (LETTERS.indexOf(TODAY[8] as (typeof LETTERS)[number]) + 1) % 365,
  );
  // Summer time moves the server's midnight by an hour, not the day.
  expect(lettersOfDay('2027-01-01T00:00:00+03:00')).toEqual(TODAY);
});
