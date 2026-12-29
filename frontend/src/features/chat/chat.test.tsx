import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { createQueryClient } from '@/app/queryClient';

import { markSeen, useChatUnread } from './chat';

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

function Count() {
  return <output>{useChatUnread()}</output>;
}

it('counts what is new in every channel once the chat has been opened', async () => {
  const later = new Date(Date.now() + 1000).toISOString();
  const message = (channel: string, mine: boolean, created_at = later) => ({
    channel,
    mine,
    created_at,
  });
  const fetched = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(() =>
      Promise.resolve(
        new Response(
          JSON.stringify([
            message('general', false),
            message('offtop', false),
            message('offtop', true),
            message('writing', false, '2020-01-01T00:00:00Z'),
          ]),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      ),
    );
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Count />
    </QueryClientProvider>,
  );
  expect(screen.getByRole('status')).toHaveTextContent('0');
  expect(fetched).not.toHaveBeenCalled();
  act(() => {
    markSeen('general');
  });
  expect(await screen.findByText('2')).toBeInTheDocument();
  // Reading a channel takes its messages off the number.
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse(later) + 1000);
  act(() => {
    markSeen('offtop');
  });
  expect(await screen.findByText('1')).toBeInTheDocument();
});
