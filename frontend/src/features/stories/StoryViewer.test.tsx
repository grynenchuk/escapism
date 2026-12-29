import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createEvent, fireEvent, render, screen, waitFor } from '@testing-library/react';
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

function page(stories: Story[], start: string, onClose: () => void, client = new QueryClient()) {
  return (
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <div className="rh-greeting">
          <StoryViewer stories={stories} start={start} onClose={onClose} />
        </div>
      </MemoryRouter>
    </QueryClientProvider>
  );
}
const show = (story: Story) => render(page([story], story.id, vi.fn()));

/** Three stories of one person, the newest first, as the server gives them. */
const words = (text: string) => STORY.texts.map((item) => ({ ...item, text }));
const THREE = [
  { ...STORY, id: '3', texts: words('Третя') },
  { ...STORY, id: '2', texts: words('Друга') },
  { ...STORY, id: '1', texts: words('Перша') },
];
const next = () => screen.getByRole('button', { name: 'Наступна історія', hidden: true });

/** A press of the given length, with the click a browser sends after it. */
function press(element: Element, from: [number, number], to: [number, number], ms: number) {
  const at = ([clientX, clientY]: [number, number]) => ({ clientX, clientY, pointerId: 1 });
  const down = createEvent.pointerDown(element, at(from));
  const up = createEvent.pointerUp(element, at(to));
  Object.defineProperty(down, 'timeStamp', { value: 1000 });
  Object.defineProperty(up, 'timeStamp', { value: 1000 + ms });
  fireEvent(element, down);
  fireEvent(element, up);
  fireEvent.click(element, { detail: 1 });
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

it('moves on after a tap, but not after a hold', () => {
  render(page(THREE, '1', vi.fn()));
  press(next(), [300, 300], [300, 300], 1200);
  expect(screen.getByText('Перша')).toBeInTheDocument();
  press(next(), [300, 300], [300, 300], 80);
  expect(screen.getByText('Друга')).toBeInTheDocument();
});

it('leaves on a swipe down', () => {
  const onClose = vi.fn();
  render(page(THREE, '1', onClose));
  press(next(), [300, 200], [305, 500], 200);
  expect(onClose).toHaveBeenCalledOnce();
  expect(screen.getByText('Перша')).toBeInTheDocument();
});

it('keeps the story in place while the arrows are used in its editor', () => {
  render(
    page(
      [
        { ...STORY, id: '9', texts: words('Нова') },
        { ...STORY, can_edit: true },
      ],
      '1',
      vi.fn(),
    ),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Редагувати історію', hidden: true }));
  fireEvent.keyDown(screen.getByRole('button', { name: 'Золотий', hidden: true }), {
    key: 'ArrowRight',
  });
  expect(
    screen.getByRole('button', { name: 'Редагувати історію', hidden: true }),
  ).toBeInTheDocument();
  expect(screen.queryByText('Нова')).toBeNull();
});

it('goes on to the next story when the shown one is gone, and closes after the last', () => {
  const onClose = vi.fn();
  const client = new QueryClient();
  const { rerender } = render(page(THREE, '2', onClose, client));
  rerender(page(THREE.slice(0, 1), '2', onClose, client));
  expect(screen.getByText('Третя')).toBeInTheDocument();
  expect(onClose).not.toHaveBeenCalled();
  rerender(page([], '2', onClose, client));
  expect(onClose).toHaveBeenCalled();
});

it('runs again once a comment sent from outside the field is on its way', async () => {
  vi.spyOn(window, 'matchMedia').mockReturnValue({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  } as unknown as MediaQueryList);
  vi.spyOn(globalThis, 'fetch').mockImplementation((request) =>
    Promise.resolve(
      Response.json(
        (request as Request).method === 'POST'
          ? { id: 'c', body: 'Так', created_at: '2026-01-01T00:00:00Z', author: STORY.author }
          : [],
      ),
    ),
  );
  show(STORY);
  const clock = () => document.querySelector<HTMLElement>('.st-bars .is-running')?.style;
  const field = screen.getByRole('textbox', { name: 'Коментар', hidden: true });
  fireEvent.focus(field);
  fireEvent.change(field, { target: { value: 'Так' } });
  fireEvent.blur(field);
  expect(clock()?.animationPlayState).toBe('paused');
  fireEvent.click(screen.getByRole('button', { name: 'Надіслати', hidden: true }));
  fireEvent.click(await screen.findByRole('button', { name: 'Згорнути коментарі', hidden: true }));
  await waitFor(() => {
    expect(clock()?.animationPlayState).toBe('running');
  });
});

it('waits for the photo before the clock starts', () => {
  vi.spyOn(window, 'matchMedia').mockReturnValue({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  } as unknown as MediaQueryList);
  show({ ...STORY, media: { id: 'm', url: '/m.jpg', content_type: 'image/jpeg' } });
  const clock = () => document.querySelector<HTMLElement>('.st-bars .is-running')?.style;
  expect(clock()?.animationPlayState).toBe('paused');
  const photo = document.querySelector('.st-media');
  if (!photo) throw new Error('no photo');
  fireEvent.load(photo);
  expect(clock()?.animationPlayState).toBe('running');
});

it('plays a clip without sound where the browser refuses sound', async () => {
  const start = vi
    .spyOn(HTMLMediaElement.prototype, 'play')
    .mockRejectedValueOnce(new DOMException('', 'NotAllowedError'))
    .mockResolvedValue();
  show({ ...STORY, media: { id: 'v', url: '/v.mp4', content_type: 'video/mp4' } });
  await waitFor(() => {
    expect(start).toHaveBeenCalledTimes(2);
  });
  expect(document.querySelector('video')?.muted).toBe(true);
});
