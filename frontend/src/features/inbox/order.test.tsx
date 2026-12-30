import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { createRef } from 'react';
import { MemoryRouter } from 'react-router';
import { expect, it, vi } from 'vitest';

import { api } from '@/shared/api/client';

import { MessageItem } from './MessageItem';
import { PinBar } from './PinBar';

const ID = '0b7f9b0e-4c1e-4a52-9a3f-6f0a7e2d1c11';
const POST = {
  path: `/posts/${ID}`,
  title: 'Зимові рядки',
  text: 'Сніг лягає тихо',
  author: { alias: 'Леся', slug: 'lesia', appearance: {} },
  comment: false,
  work_title: null,
  place: 'Зимова читальня',
  picture: null,
  seconds: 65,
};

it('shows a post from a chat as a card instead of its address', async () => {
  render(
    <MemoryRouter>
      <QueryClientProvider client={new QueryClient()}>
        <MessageItem
          message={{
            id: 'm',
            body: `Послухай\nhttps://escapism.example/posts/${ID}`,
            mine: false,
            post: POST,
          }}
          actions={{ edit: vi.fn(), react: vi.fn(), remove: vi.fn(), busy: false }}
          onReply={vi.fn()}
          onEdit={vi.fn()}
          onHide={vi.fn()}
        />
      </QueryClientProvider>
    </MemoryRouter>,
  );
  const card = screen.getByRole('button', { name: /Зимові рядки/ });
  expect(screen.getByText(/Прочитано вголос, 1:05/)).toBeVisible();
  expect(screen.getByText('Послухай')).toBeVisible();
  expect(screen.queryByText(/escapism\.example/)).toBeNull();

  // Pressed, it is read whole over the chat, with the way to its own page.
  vi.spyOn(api, 'GET').mockImplementation((() =>
    Promise.resolve({
      data: { ancestors: [], replies: [], post: { body: 'Сніг лягає тихо, до ранку', media: [] } },
      response: new Response(),
    })) as never);
  fireEvent.click(card);
  const reader = screen.getByRole('dialog', { name: 'Зимові рядки' });
  expect(await within(reader).findByText('Сніг лягає тихо, до ранку')).toBeVisible();
  expect(within(reader).getByRole('link')).toHaveAttribute('href', `/posts/${ID}`);
});

it('turns through what is pinned and lists the rest', () => {
  Element.prototype.scrollIntoView = vi.fn();
  const thread = createRef<HTMLDivElement>();
  const unpin = vi.fn();
  const pin = (id: string, body: string) => ({
    id,
    body,
    author: { alias: 'Леся' },
    can_pin: true,
  });
  render(
    <>
      <PinBar
        pins={[pin('a', 'Правила'), pin('b', 'Стара новина')]}
        thread={thread}
        onUnpin={unpin}
      />
      <div ref={thread}>
        <div data-message-id="a" />
      </div>
    </>,
  );
  fireEvent.click(screen.getByRole('button', { name: /Правила/ }));
  expect(thread.current?.firstElementChild).toHaveClass('is-asked');
  // The next one is too old to be in the thread: it is read in the list.
  fireEvent.click(screen.getByRole('button', { name: /2 з 2.*Стара новина/ }));
  expect(screen.getByRole('dialog', { name: 'Закріплене' })).toBeVisible();
  const [first] = screen.getAllByRole('button', { name: 'Відкріпити' });
  if (first) fireEvent.click(first);
  expect(unpin).toHaveBeenCalledWith('a');
});
