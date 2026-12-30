import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';

import { api } from '@/shared/api/client';

import { type SharedWork, SharePost } from './SharePost';
import type { Post } from './social';

vi.mock('@/features/premium/api', () => ({ useIsPremium: () => false }));

const AUTHOR = { alias: 'Леся', slug: 'lesia', appearance: {} };
const POST = { id: 'p1', title: null, topic: '', body: 'Сніг', author: AUTHOR } as unknown as Post;

const answer = (data: unknown) => Promise.resolve({ data, response: new Response() }) as never;

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(api, 'GET').mockImplementation(((path: string) => {
    if (path.endsWith('/topics'))
      return answer([
        { id: 'news', title: 'Новини', can_write: false },
        { id: 'poems', title: 'Вірші', can_write: true },
      ]);
    if (path === '/api/v1/conversations')
      return answer([{ id: 'c1', with: AUTHOR, last_message_at: '2026-12-30T10:00:00Z' }]);
    if (path.includes('group'))
      return answer([{ slug: 'zyma', name: 'Зимова читальня', avatar_url: null }]);
    return answer({ items: [], next_cursor: null });
  }) as never);
});

const show = (thing: { post: Post } | { work: SharedWork } = { post: POST }) =>
  render(
    <MemoryRouter>
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <SharePost {...thing} onClose={vi.fn()} />
      </QueryClientProvider>
    </MemoryRouter>,
  );

it('sends to several chats at once, to a community in a thread open for writing', async () => {
  const sent = vi.spyOn(api, 'POST').mockImplementation((() => answer({})) as never);
  show();
  expect(screen.getByRole('button', { name: 'Надіслати' })).toBeDisabled();
  fireEvent.click(await screen.findByRole('button', { name: /Зимова читальня/ }));
  fireEvent.click(screen.getByRole('button', { name: /Леся/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Що читаю' }));
  fireEvent.click(screen.getByRole('button', { name: 'Надіслати (3)' }));
  expect(await screen.findByText('Надіслано в чати: 3.')).toBeVisible();
  expect((sent.mock.calls as unknown[][]).map((call) => call[1])).toEqual([
    expect.objectContaining({ params: { path: { slug: 'zyma', topic_id: 'poems' } } }),
    expect.objectContaining({ params: { path: { conversation_id: 'c1' } } }),
    expect.objectContaining({ params: { path: { channel: 'reading' } } }),
  ]);
});

it('after a failure sends only where the post has not arrived', async () => {
  let times = 0;
  vi.spyOn(api, 'POST').mockImplementation((() => {
    times += 1;
    return times === 2 ? Promise.reject(new Error('Немає звʼязку')) : answer({});
  }) as never);
  show();
  fireEvent.click(await screen.findByRole('button', { name: /Леся/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Офтоп' }));
  fireEvent.click(screen.getByRole('button', { name: 'Надіслати (2)' }));
  await screen.findByRole('alert');
  expect(screen.getByRole('button', { name: /Леся/ })).toHaveAttribute('aria-pressed', 'false');
  expect(screen.getByRole('button', { name: 'Офтоп' })).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(screen.getByRole('button', { name: 'Надіслати' }));
  await waitFor(() => {
    expect(times).toBe(3);
  });
});

it('sends a work by its own address', async () => {
  const sent = vi.spyOn(api, 'POST').mockImplementation((() => answer({})) as never);
  show({ work: { slug: 'zyma', title: 'Зима', author: AUTHOR, cover_url: null } });
  fireEvent.click(screen.getByRole('button', { name: 'Пишу' }));
  fireEvent.click(screen.getByRole('button', { name: 'Надіслати' }));
  await screen.findByText('Надіслано.');
  expect((sent.mock.calls as unknown[][])[0]?.[1]).toMatchObject({
    body: { body: `${window.location.origin}/works/zyma` },
  });
});
