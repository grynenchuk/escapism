import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';

import { createQueryClient } from '@/app/queryClient';
import { LiteraryTinder } from '@/features/discovery/LiteraryTinder';
import { PopupHost } from '@/shared/popups/PopupHost';

import { WorkMenu } from './WorkMenu';

const WORK = {
  id: 'w1',
  slug: 'snih',
  title: 'Сніг',
  format: 'post',
  summary: '',
  excerpt: 'Іде сніг тихо і біло',
  cover_url: null,
  category: null,
  tags: [],
  author: { alias: 'Ада', slug: 'ada' },
  published_at: '2026-12-21T10:00:00Z',
  word_count: 4,
  minutes: 1,
  view_count: 0,
  pinned: false,
};

let asked: string[] = [];
beforeEach(() => {
  asked = [];
  // jsdom has neither of these.
  HTMLElement.prototype.hidePopover = vi.fn();
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
    const request = input instanceof Request ? input : new Request(input);
    const key = `${request.method} ${new URL(request.url).pathname}`;
    asked.push(key);
    const body = key.endsWith('/opening')
      ? { text: 'Іде сніг\nтихо\n\nі біло' }
      : key === 'GET /api/v1/works/snih/likes'
        ? [
            {
              person: { alias: 'Леся', slug: 'lesia', appearance: {} },
              kind: 'like',
              created_at: '',
            },
          ]
        : null;
    return Promise.resolve(
      body
        ? Response.json(body)
        : new Response(null, { status: request.method === 'DELETE' ? 204 : 404 }),
    );
  });
});

function show(slug: string | null, onDeleted = vi.fn(), work = WORK) {
  const client = createQueryClient();
  client.setQueryData(['me'], slug ? { slug } : null);
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <WorkMenu work={work} onDeleted={onDeleted} />
        <PopupHost />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return onDeleted;
}

const dots = { name: 'Дії з твоїм твором «Сніг»' };

it.each([null, 'inshyi'])('is not there for others (%s)', (slug) => {
  show(slug);
  expect(screen.queryByRole('button', dots)).not.toBeInTheDocument();
});

it('leads the author to the editor and deletes only after a yes', async () => {
  const user = userEvent.setup();
  const onDeleted = show('ada');
  expect(screen.getByRole('button', dots)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Редагувати', hidden: true })).toHaveAttribute(
    'href',
    '/author/works/w1',
  );
  const remove = 'DELETE /api/v1/manage/works/w1';
  await user.click(screen.getByText('Видалити'));
  expect(await screen.findByText('Видалити «Сніг»?')).toBeInTheDocument();
  expect(asked).not.toContain(remove);
  const yes = screen.getAllByRole('button', { name: 'Видалити' }).at(-1);
  if (yes) await user.click(yes);
  await waitFor(() => {
    expect(onDeleted).toHaveBeenCalledTimes(1);
  });
  expect(asked).toContain(remove);
});

it.each([
  [false, 'Закріпити', 'PUT'],
  [true, 'Відкріпити', 'DELETE'],
])('pins the work or takes it down (%s)', async (pinned, label, method) => {
  const user = userEvent.setup();
  show('ada', vi.fn(), { ...WORK, pinned });
  await user.click(screen.getByText(label));
  await waitFor(() => {
    expect(asked).toContain(`${method} /api/v1/manage/works/w1/pin`);
  });
});

it('names the people who liked the work', async () => {
  const user = userEvent.setup();
  show('ada');
  await user.click(screen.getByText('Хто вподобав'));
  expect(await screen.findByRole('link', { name: /Леся/ })).toHaveAttribute(
    'href',
    '/authors/lesia',
  );
});

it('deals what is not liked yet, with an empty heart', async () => {
  const client = createQueryClient();
  client.setQueryData(['me'], null);
  // Turned past once before: it may still be liked after a reshuffle.
  localStorage.setItem('escapism.tinder', JSON.stringify({ seen: {}, history: ['w1'] }));
  const loved = { ...WORK, id: 'w2', slug: 'liked', title: 'Уже моє', liked: true };
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <LiteraryTinder works={[loved, WORK] as never} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  expect(await screen.findByRole('heading', { name: WORK.title })).toBeInTheDocument();
  expect(screen.queryByText('Уже моє')).toBeNull();
  const heart = screen.getByRole('button', { name: 'До серця' });
  expect(heart).toBeEnabled();
  expect(heart.querySelector('svg')).toHaveAttribute('fill', 'none');
  localStorage.clear();
});

it('deals a poem line by line without opening the work itself', async () => {
  const client = createQueryClient();
  client.setQueryData(['me'], null);
  const { container } = render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <LiteraryTinder works={[WORK as never]} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await waitFor(() => {
    expect(container.querySelector('.tnd-text')?.textContent).toMatch(/Іде сніг\n+тихо\n+і біло/);
  });
  expect(asked).not.toContain('GET /api/v1/works/snih');
});
