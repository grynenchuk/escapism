import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';

import { createQueryClient } from '@/app/queryClient';

import { GroupEntry } from './GroupTopics';

afterEach(() => {
  vi.restoreAllMocks();
});

const topic = (id: string, title: string, unread: number) => ({
  id,
  title,
  unread,
  last_message: null,
  last_author: null,
  last_message_at: null,
});

it('unfolds the threads of a community, each with its unread number', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
    const { url } = input as Request;
    const body = url.endsWith('/topics')
      ? [topic('t1', 'Поезія', 3), topic('t2', 'Офтоп', 120), topic('t3', 'Тиша', 0)]
      : { my_role: 'member' };
    return Promise.resolve(
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
  });
  render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter>
        <GroupEntry
          active={false}
          topicId=""
          chat={{
            slug: 'verse',
            name: 'Клуб',
            avatar_url: null,
            topics: 3,
            last_message: null,
            last_author: null,
            last_message_at: null,
            unread: 123,
            unread_topic_id: 't2',
          }}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  expect(screen.queryByRole('navigation', { name: 'Гілки' })).toBeNull();
  await userEvent.click(screen.getByRole('button', { name: 'Гілки чату «Клуб»' }));
  expect(await screen.findByRole('link', { name: /Поезія/ })).toHaveTextContent('3');
  expect(screen.getByRole('link', { name: /Офтоп/ })).toHaveTextContent('99+');
  expect(screen.getByRole('link', { name: 'Тиша' })).toHaveAttribute(
    'href',
    '/messages/c/verse/t3',
  );
});
