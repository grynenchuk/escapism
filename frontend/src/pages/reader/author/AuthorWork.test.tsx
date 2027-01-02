import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { expect, it, vi } from 'vitest';

import type { components } from '@/shared/api/schema';

import { AuthorWork } from './AuthorWork';

const WORK: components['schemas']['AuthorWorkCard'] = {
  id: '1',
  slug: 'lyst',
  format: 'post',
  title: 'Лист до себе',
  summary: '',
  excerpt: 'Я пишу собі з минулого грудня.',
  cover_url: null,
  pinned: true,
  category: null,
  tags: ['зима'],
  author: { alias: 'Автор', slug: 'avtor' } as components['schemas']['AuthorOut'],
  published_at: '2026-12-21T10:00:00Z',
  word_count: 120,
  minutes: 1,
  view_count: 2,
  like_count: 5,
  comment_count: 3,
  repost_count: 0,
  liked: false,
  saved: false,
  reposted: false,
};

function show(onPeek: () => void, onDiscuss = vi.fn(), work = WORK) {
  const client = new QueryClient();
  client.setQueryData(['me'], null);
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <AuthorWork work={work} tile state={null} onPeek={onPeek} onDiscuss={onDiscuss} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return client;
}

it('looks inside on a click and leaves a new tab to the browser', () => {
  const onPeek = vi.fn();
  show(onPeek);
  const title = screen.getByRole('link', { name: 'Лист до себе' });
  // fireEvent answers false when the page kept the browser from following the link.
  expect(fireEvent.click(title)).toBe(false);
  expect(onPeek).toHaveBeenCalledTimes(1);
  fireEvent.click(title, { ctrlKey: true });
  expect(onPeek).toHaveBeenCalledTimes(1);
  expect(title).toHaveAttribute('href', '/works/lyst');
});

it('keeps a direct way to the reading page', () => {
  show(vi.fn());
  expect(screen.getByRole('link', { name: 'Читати «Лист до себе»' })).toHaveAttribute(
    'href',
    '/works/lyst',
  );
  expect(screen.getByText('Закріплено')).toBeInTheDocument();
});

it('shows what readers made of the work, opens the comments and asks a guest to join', () => {
  // jsdom has no showModal.
  HTMLDialogElement.prototype.showModal = vi.fn();
  const onDiscuss = vi.fn();
  show(vi.fn(), onDiscuss);
  fireEvent.click(screen.getByRole('button', { name: 'Коментарі: 3' }));
  expect(onDiscuss).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: 'Подобається: 5' }));
  expect(screen.getByText('Зареєструйся, щоб вподобати твір')).toBeInTheDocument();
});

it('never shows fewer views than likes, a like just given included', async () => {
  const views = () => screen.getByTitle('Перегляди').textContent.trim();
  const client = show(vi.fn(), vi.fn(), { ...WORK, view_count: 5, like_count: 5 });
  expect(views()).toBe('5');
  act(() => {
    client.setQueryData(['work-marks', 'lyst'], { liked: true, saved: false, reposted: false });
  });
  expect(await screen.findByRole('button', { name: 'Подобається: 6' })).toBeInTheDocument();
  expect(views()).toBe('6');
});
