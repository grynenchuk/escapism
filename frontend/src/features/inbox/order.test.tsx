import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useRef } from 'react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { api } from '@/shared/api/client';

import { MessageItem } from './MessageItem';
import { PinsButton } from './Pins';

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

describe('what is pinned in a chat', () => {
  const pin = (id: string, body: string) => ({
    id,
    body,
    author: { alias: 'Леся' },
    can_pin: true,
  });
  const RULES = pin('a', 'Правила');
  const NEWS = pin('b', 'Стара новина');
  const unpin = vi.fn();

  function Chat({ pins = [RULES, NEWS], chat = 'one' }) {
    const thread = useRef<HTMLDivElement>(null);
    return (
      <>
        <PinsButton key={chat} chat={chat} pins={pins} thread={thread} onUnpin={unpin} />
        <div ref={thread}>
          <div data-message-id="a" tabIndex={-1} />
        </div>
      </>
    );
  }
  const button = () => screen.getByRole('button', { name: /закріплен/ });
  const list = () => screen.queryByRole('dialog', { name: 'Закріплене' });

  beforeEach(() => {
    localStorage.clear();
    unpin.mockClear();
    Element.prototype.scrollIntoView = vi.fn();
  });

  it('is only a button with their number until it is asked for', async () => {
    const { rerender } = render(<Chat />);
    expect(button()).toHaveTextContent('2');
    expect(screen.queryByText('Правила')).toBeNull();

    await userEvent.tab();
    expect(button()).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(list()).toBeVisible();
    expect(screen.getByText('Правила')).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Закрити' }));
    expect(list()).toBeNull();
    expect(button()).toHaveFocus();

    rerender(<Chat pins={[]} />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('marks what was pinned since the list was last open, in each chat apart', async () => {
    const { rerender, unmount } = render(<Chat pins={[RULES]} />);
    expect(button()).toHaveAccessibleName('1 закріплене повідомлення, є нові');
    await userEvent.click(button());
    await userEvent.click(screen.getByRole('button', { name: 'Закрити' }));
    expect(button()).toHaveAccessibleName('1 закріплене повідомлення');

    rerender(<Chat />);
    expect(button()).toHaveAccessibleName('2 закріплені повідомлення, є нові');
    await userEvent.click(button());
    unmount();

    // Remembered by this browser, and taking one off is not news.
    const again = render(<Chat />);
    expect(button()).toHaveAccessibleName('2 закріплені повідомлення');
    again.rerender(<Chat pins={[NEWS]} />);
    expect(button()).toHaveAccessibleName('1 закріплене повідомлення');
    again.rerender(<Chat chat="two" />);
    expect(button()).toHaveAccessibleName(/є нові/);
  });

  it('leads to the message, and says when it is too old to be in the thread', async () => {
    const { container } = render(<Chat />);
    await userEvent.click(button());
    const [first, second] = screen.getAllByRole('button', { name: 'До повідомлення' });
    await userEvent.click(second as HTMLElement);
    expect(screen.getByRole('status')).toHaveTextContent(/давнє/);
    await userEvent.click(first as HTMLElement);
    expect(list()).toBeNull();
    const target = container.querySelector('[data-message-id="a"]');
    expect(target).toHaveClass('is-asked');
    expect(target).toHaveFocus();
  });

  it('lets the staff unpin from the list', async () => {
    render(<Chat pins={[RULES, { ...NEWS, can_pin: false }]} />);
    await userEvent.click(button());
    await userEvent.click(screen.getByRole('button', { name: 'Відкріпити' }));
    expect(unpin).toHaveBeenCalledWith('a');
  });
});
