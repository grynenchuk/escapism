import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { expect, it, vi } from 'vitest';

import { createQueryClient } from '@/app/queryClient';

import { PromoteButton } from './PromoteButton';
import { PromoteWorks } from './PromoteWorks';

const work = (id: string, title: string) => ({ id, slug: id, title, category: null, minutes: 3 });

const PROMOTIONS = {
  balance: 500,
  plans: [{ hours: 6, price: 200, full_price: 200 }],
  free_available: false,
  free_hours: 6,
  max_active: 3,
  items: [
    {
      id: 'p1',
      target: 'work',
      target_id: 'w2',
      title: 'Дощ',
      hours: 6,
      price: 200,
      views: 12,
      created_at: '2026-12-22T08:00:00Z',
      ends_at: new Date(Date.now() + 3 * 3_600_000 - 5_000).toISOString(),
      active: true,
    },
  ],
};

function open(promotions = PROMOTIONS) {
  const asked: Request[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
    const request = input instanceof Request ? input : new Request(input);
    asked.push(request.clone());
    const body = new URL(request.url).pathname.startsWith('/api/v1/authors/')
      ? { works: { total: 2, items: [work('w1', 'Ранок'), work('w2', 'Дощ')] } }
      : promotions;
    return Promise.resolve(Response.json(body));
  });
  render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter>
        <PromoteWorks slug="lesia" onClose={vi.fn()} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return asked;
}

it('promotes the chosen work for the price that was shown', async () => {
  const asked = open();
  await userEvent.click(await screen.findByRole('button', { name: /Ранок/ }));
  await userEvent.click(await screen.findByRole('button', { name: /Просунути за/ }));
  await waitFor(() => {
    expect(asked.some((request) => request.method === 'POST')).toBe(true);
  });
  const sent = asked.find((request) => request.method === 'POST');
  expect(await sent?.json()).toMatchObject({ work_id: 'w1', hours: 6, expected_price: 200 });
});

it('shows how a running promotion goes and does not sell it twice', async () => {
  open();
  const running = await screen.findByRole('button', { name: /Дощ/ });
  expect(running).toBeDisabled();
  expect(running).toHaveTextContent('Просувається ще 3 год · показів: 12');
});

it('offers nothing more once the limit is reached', async () => {
  open({ ...PROMOTIONS, max_active: 1 });
  expect(await screen.findByRole('button', { name: /Ранок/ })).toBeDisabled();
  expect(screen.getByText(/не більше 1/)).toBeInTheDocument();
});

it('does not offer to promote a post that is being shown already', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(() =>
    Promise.resolve(
      Response.json({
        ...PROMOTIONS,
        items: [{ ...PROMOTIONS.items[0], target: 'post', target_id: 'd1' }],
      }),
    ),
  );
  render(
    <QueryClientProvider client={createQueryClient()}>
      <PromoteButton target={{ post_id: 'd1' }} />
    </QueryClientProvider>,
  );
  expect(await screen.findByRole('button', { name: 'Просувається' })).toBeDisabled();
});
