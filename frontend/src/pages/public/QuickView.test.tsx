import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createQueryClient } from '@/app/queryClient';
import { refreshReading } from '@/features/works/refresh';
import type { components } from '@/shared/api/schema';

import { QuickView } from './QuickView';

type Work = components['schemas']['WorkPage'];
type Chapter = components['schemas']['ChapterPage'];

const card: components['schemas']['WorkCard'] = {
  id: '1',
  slug: 'virsh',
  format: 'post',
  title: 'Сніг',
  summary: '',
  excerpt: 'Іде сніг',
  cover_url: null,
  pinned: false,
  category: { id: 'prose', slug: 'prose', label: 'Проза', parent_id: null, work_count: 1 },
  tags: [],
  author: { alias: 'Леся', slug: 'lesia', appearance: {} },
  published_at: '2026-12-01T00:00:00Z',
  word_count: 2,
  minutes: 1,
  view_count: 3,
};
const plain = { frame: '', align: '', line_align: '' } as const;

/** What the server keeps; a test changes it as an author would. */
let work: Partial<Work>;
let chapter: Partial<Chapter>;

beforeEach(() => {
  work = { ...card, ...plain, body: 'Іде сніг', chapters: [] };
  chapter = {};
  // jsdom has no modal dialogs.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
    const { pathname } = new URL(input instanceof Request ? input.url : String(input));
    const body = pathname.includes('/chapters/') ? chapter : work;
    return Promise.resolve(
      new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } }),
    );
  });
});

function open(shown = card) {
  const client = createQueryClient();
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <QuickView work={shown} to="/works/virsh" onClose={() => undefined} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return client;
}

const text = async () =>
  waitFor(() => {
    const found = document.querySelector('.qv-prose');
    if (!found) throw new Error('no text yet');
    return found;
  });

describe('the window of a work', () => {
  it('sets the text as its author did', async () => {
    Object.assign(work, { frame: 'double', align: 'center', line_align: 'right' });
    open();
    const prose = await text();
    expect(prose).toHaveClass('al-center', 'ln-right');
    expect(prose).not.toHaveClass('is-verse');
    expect(prose.querySelector('.wk-framed.is-double > .wk-lines')).toHaveTextContent('Іде сніг');
  });

  it('leaves a work without a setting as it was', async () => {
    open();
    expect((await text()).className).toBe('qv-prose');
    expect(document.querySelector('.wk-framed')).toBeNull();
  });

  it('knows a poem and a text that starts with an indent', async () => {
    work.category = { ...card.category, id: 'poetry' } as Work['category'];
    work.body = '    Іде сніг';
    open();
    expect(await text()).toHaveClass('is-verse', 'is-indented');
  });

  it('sets the first chapter of a book too', async () => {
    Object.assign(work, {
      format: 'book',
      body: '',
      chapters: [{ id: '2', position: 1, title: 'Початок', word_count: 2 }],
    });
    chapter = { ...plain, body: 'Розділ', frame: 'line', align: 'right', line_align: 'center' };
    open({ ...card, format: 'book' });
    const prose = await text();
    expect(prose).toHaveClass('al-right', 'ln-center');
    expect(prose.querySelector('.wk-framed.is-line')).toHaveTextContent('Розділ');
  });

  it('shows what the author has changed since', async () => {
    const client = open();
    await text();
    Object.assign(work, { title: 'Відлига', body: 'Тане сніг', align: 'left' });
    await act(() => refreshReading(client));
    expect(await screen.findByRole('heading', { name: 'Відлига' })).toBeInTheDocument();
    expect(await text()).toHaveClass('al-left');
    expect(await text()).toHaveTextContent('Тане сніг');
  });
});
