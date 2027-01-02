import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { expect, it, vi } from 'vitest';

import { ChatPage } from './ChatPage';

const MESSAGE = {
  id: 'm1',
  channel: 'general',
  body: 'Добрий вечір усім',
  created_at: '2026-12-20T18:00:00Z',
  edited: false,
  mine: false,
  read: false,
  can_delete: false,
  author: { alias: 'Остап', slug: 'ostap', appearance: {} },
};

it('keeps the place of the messages while they load and offers to try again after a failure', async () => {
  let works = false;
  vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
    const url = new URL(input instanceof Request ? input.url : String(input), 'http://localhost');
    const json = (body: unknown, status = 200) =>
      Promise.resolve(
        new Response(JSON.stringify(body), {
          status,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    if (url.pathname === '/api/v1/chat/messages')
      return works ? json([MESSAGE]) : json({ error: { code: 'internal', message: 'Збій.' } }, 500);
    if (url.pathname === '/api/v1/chat/pins') return json([]);
    return json({ error: { code: 'not_authenticated', message: 'Увійди.' } }, 401);
  });
  render(
    <MemoryRouter initialEntries={['/chat']}>
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <ChatPage />
      </QueryClientProvider>
    </MemoryRouter>,
  );
  expect(screen.getByRole('status', { name: 'Завантажуємо повідомлення…' })).toBeInTheDocument();
  expect(await screen.findByText('Повідомлення не завантажились')).toBeInTheDocument();
  // A failure is not an empty chat.
  expect(screen.queryByText(/Тут ще тихо/)).toBeNull();

  works = true;
  await userEvent.click(screen.getByRole('button', { name: /раз/ }));
  expect(await screen.findByText('Добрий вечір усім')).toBeInTheDocument();
  await waitFor(() => {
    expect(screen.queryByText('Повідомлення не завантажились')).toBeNull();
  });
});
