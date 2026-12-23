import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import type { LetterDraw } from '@/features/economy/api';

import { Letters } from './Letters';
import { LETTERS } from './letter-texts';

const WIN = { envelope: 2, code: 'letter15', amount: 15, item_name: null };

function show(draw: LetterDraw) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Letters draw={draw} />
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
  await user.click(screen.getByRole('button', { name: 'Відкрити, коли сумно' }));
  const letter = await screen.findByRole('dialog', { name: 'Відкрити, коли сумно' });
  expect(letter).toHaveTextContent(LETTERS[2]?.lines[0] ?? '');
  expect(letter).toHaveTextContent('+15 Іскорок');
  await user.click(screen.getByRole('button', { name: 'Закрити лист' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByRole('button', { name: 'Прочитати опівночі' })).toBeDisabled();
  expect(fetch).toHaveBeenCalledTimes(1);
});

it('lets the letter opened earlier today be read again, and no other', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch');
  show({ available: false, opened: WIN, prizes: [] });
  expect(screen.getByRole('button', { name: 'Прочитати опівночі' })).toBeDisabled();
  await userEvent.click(screen.getByRole('button', { name: /Відкрити, коли сумно/ }));
  expect(screen.getByRole('dialog')).toHaveTextContent('+15 Іскорок');
  expect(fetch).not.toHaveBeenCalled();
});
