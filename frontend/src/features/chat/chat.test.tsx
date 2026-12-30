import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { createQueryClient } from '@/app/queryClient';

import { type Reads, useChat, useChatUnread, useMarkRead } from './chat';

afterEach(() => {
  vi.restoreAllMocks();
});

const at = (minute: number) => `2026-12-30T10:0${String(minute)}:00Z`;
const message = (channel: string, minute: number, mine = false) => ({
  id: `${channel}${String(minute)}`,
  channel,
  mine,
  created_at: at(minute),
});
const MESSAGES = [
  message('general', 1),
  message('offtop', 2),
  message('offtop', 3, true),
  message('general', 4),
];

function Menu() {
  return <output>{useChatUnread()}</output>;
}
function Page() {
  const { unread } = useChat();
  const mark = useMarkRead();
  return (
    <button
      onClick={() => {
        mark('general', at(4));
      }}
    >
      {unread('general')} {unread('offtop')}
    </button>
  );
}

function show(reads: Reads, page = false) {
  const asked: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
    const { method, url } = input as Request;
    asked.push(`${method} ${new URL(url).pathname}`);
    if (method === 'POST') return Promise.resolve(new Response(null, { status: 204 }));
    return Promise.resolve(Response.json(url.endsWith('/reads') ? reads : MESSAGES));
  });
  const client = createQueryClient();
  client.setQueryData(['me'], { id: 'me' });
  render(
    <QueryClientProvider client={client}>
      <Menu />
      {page ? <Page /> : null}
    </QueryClientProvider>,
  );
  return asked;
}

it('counts nothing for whoever has never opened the chat', async () => {
  const asked = show({});
  await waitFor(() => {
    expect(asked).toEqual(['GET /api/v1/chat/reads']);
  });
  expect(screen.getByRole('status')).toHaveTextContent('0');
});

it('counts what came after the last visit, wherever that was', async () => {
  // Read on another device up to the second minute.
  show({ general: at(2), offtop: at(1) });
  expect(await screen.findByText('1')).toBeInTheDocument();
});

it('clears the number of the menu on opening the chat, and keeps those of other channels', async () => {
  const asked = show({ general: at(0), offtop: at(0) }, true);
  expect(await screen.findByText('3')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '2 1' }));
  expect(await screen.findByRole('button', { name: '0 1' })).toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('0');
  expect(asked).toContain('POST /api/v1/chat/channels/general/read');
});
