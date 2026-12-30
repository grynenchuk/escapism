import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeAll, expect, it, vi } from 'vitest';

import type { Story } from './api';
import { StoryViewer } from './StoryViewer';

const STORY = {
  id: '1',
  author: { alias: 'Ліна', slug: 'lina', appearance: {} },
  community: null,
  work: null,
  media: null,
  link: null,
  caption: '',
  texts: [],
  background: 'plum',
  can_edit: false,
  can_delete: false,
  seen: true,
  likes: 0,
  liked: false,
  comments: 0,
  views: null,
} as unknown as Story;

beforeAll(() => {
  // jsdom has neither of them.
  HTMLDialogElement.prototype.showModal = vi.fn();
  Element.prototype.scrollIntoView = vi.fn();
});

/** A server that answers a comment only when the test says so. */
function server() {
  const answers: ((response: Response) => void)[] = [];
  const saved: unknown[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
    const { method, url } = input as Request;
    if (method === 'POST' && url.endsWith('/comments'))
      return new Promise((resolve) => {
        answers.push(resolve);
      });
    return Promise.resolve(url.endsWith('/comments') ? Response.json(saved) : Response.json([]));
  });
  return { answers, saved };
}

function open() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(['me'], { id: 'me', alias: 'Читач', slug: 'chytach', is_public: true });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <StoryViewer stories={[STORY]} start="1" onClose={vi.fn()} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

function say(words: string) {
  const field = screen.getByRole('textbox', { name: 'Коментар', hidden: true });
  fireEvent.focus(field);
  fireEvent.change(field, { target: { value: words } });
  fireEvent.submit(field.closest('form') as HTMLFormElement);
}

const COMMENT = {
  id: 'c1',
  body: 'Гарно',
  created_at: '2026-12-30T08:00:00Z',
  author: { alias: 'Читач', slug: 'chytach', appearance: {} },
  can_delete: true,
};

it('shows a comment before the server has answered, and once after it has', async () => {
  const { answers, saved } = server();
  open();
  say('Гарно');
  expect(await screen.findByText('Гарно')).toBeInTheDocument();
  await waitFor(() => {
    expect(answers).toHaveLength(1);
  });
  expect(saved).toHaveLength(0);
  saved.push(COMMENT);
  answers[0]?.(Response.json(COMMENT, { status: 201 }));
  await waitFor(() => {
    expect(document.querySelector('[data-comment="c1"]')).not.toBeNull();
  });
  expect(screen.getAllByText('Гарно')).toHaveLength(1);
});

it('keeps the words that did not arrive and sends them again', async () => {
  const { answers } = server();
  open();
  say('Гарно');
  await waitFor(() => {
    expect(answers).toHaveLength(1);
  });
  answers[0]?.(Response.json({ error: { code: 'x', message: 'Збій' } }, { status: 500 }));
  fireEvent.click(await screen.findByRole('button', { name: 'Повторити', hidden: true }));
  await waitFor(() => {
    expect(answers).toHaveLength(2);
  });
  expect(screen.getByText('Гарно')).toBeInTheDocument();
  expect(screen.queryByRole('alert', { hidden: true })).toBeNull();
});
