import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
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
  texts: [{ text: 'Добрий ранок', x: 50, y: 50, size: 'medium', color: '#ffffff' }],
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
  // jsdom has no showModal.
  HTMLDialogElement.prototype.showModal = vi.fn();
});

function show(story: Story) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <div className="rh-greeting">
          <StoryViewer stories={[story]} start={story.id} onClose={vi.fn()} />
        </div>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

it('opens outside the page, so that the page’s styles do not reach the words', () => {
  const { container } = show(STORY);
  expect(screen.getByText('Добрий ранок').closest('dialog')?.parentElement).toBe(document.body);
  expect(container.querySelector('dialog')).toBeNull();
});

it('offers the list of views only to whoever manages the story', () => {
  const { unmount } = show(STORY);
  expect(screen.queryByRole('button', { name: /перегляд/i, hidden: true })).toBeNull();
  unmount();
  show({ ...STORY, views: 3 });
  expect(screen.getByRole('button', { name: '3 перегляди', hidden: true })).toBeInTheDocument();
});

it('folds the list of views when a comment is begun, to leave room for the keyboard', () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({ viewers: [], closed: 0 }));
  show({ ...STORY, views: 3 });
  fireEvent.click(screen.getByRole('button', { name: '3 перегляди', hidden: true }));
  expect(screen.getByRole('region', { name: 'Перегляди', hidden: true })).toBeInTheDocument();
  fireEvent.focus(screen.getByRole('textbox', { name: 'Коментар', hidden: true }));
  expect(screen.queryByRole('region', { name: 'Перегляди', hidden: true })).toBeNull();
});
