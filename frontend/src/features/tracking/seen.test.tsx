import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { components } from '@/shared/api/schema';

type Work = components['schemas']['AuthorWorkCard'];

const SCREEN = 800;
let sent: string[][];
let answer: () => Promise<Response>;
/** What is watched now: the element, and how to say what part of it is on the screen. */
let watched: Map<Element, (ratio: number, height?: number) => void>;

beforeEach(() => {
  vi.useFakeTimers();
  // What was reported is remembered for the whole visit: each test is a new one.
  vi.resetModules();
  sent = [];
  watched = new Map();
  answer = () => Promise.resolve(new Response(null, { status: 204 }));
  vi.stubGlobal(
    'fetch',
    vi.fn(async (request: Request) => {
      if (!request.url.endsWith('/api/v1/views'))
        return Response.json(request.url.endsWith('/opening') ? { text: 'Сніг іде' } : null);
      sent.push(((await request.json()) as { works: string[] }).works);
      return answer();
    }),
  );
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      private readonly mine = new Set<Element>();
      constructor(private readonly tell: (entries: unknown[]) => void) {}
      observe(card: Element) {
        this.mine.add(card);
        watched.set(card, (ratio, height = 200) => {
          this.tell([
            {
              isIntersecting: ratio > 0,
              intersectionRatio: ratio,
              intersectionRect: { height: height * ratio },
              rootBounds: { height: SCREEN },
            },
          ]);
        });
      }
      disconnect() {
        this.mine.forEach((card) => watched.delete(card));
      }
    },
  );
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'globalPrivacyControl');
  Reflect.deleteProperty(document, 'visibilityState');
});

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const show = (card: string, ratio: number, height?: number) => {
  act(() => watched.get(screen.getByText(card))?.(ratio, height));
};
const turnTab = (state: 'hidden' | 'visible') => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: state });
  fireEvent(document, new Event('visibilitychange'));
};

async function cards(...ids: string[]) {
  const { useSeen } = await import('./seen');
  function Card({ id }: { id: string }) {
    return <p ref={useSeen(id)}>{id}</p>;
  }
  return render(ids.map((id) => <Card key={id} id={id} />));
}

it('counts a card once half of it was on the screen for a second', async () => {
  await cards('half', 'less', 'passed', 'below');
  show('half', 0.5);
  show('less', 0.4);
  show('passed', 1);
  await pass(700);
  show('passed', 0);
  await pass(10_000);
  expect(sent).toEqual([['half']]);
});

it('counts a card too tall for the screen when it fills half of the screen', async () => {
  await cards('tall', 'edge');
  show('tall', 0.2, 2400);
  show('edge', 0.1, 2400);
  await pass(10_000);
  expect(sent).toEqual([['tall']]);
});

it('sends the works together, each once a visit, and no more than the server takes', async () => {
  const ids = Array.from({ length: 21 }, (_, at) => `work-${String(at)}`);
  const page = await cards(...ids);
  ids.slice(0, 2).forEach((id) => {
    show(id, 1);
  });
  await pass(3000);
  expect(sent).toEqual([]);
  await pass(4000);
  expect(sent).toEqual([['work-0', 'work-1']]);
  page.unmount();

  // The list is opened again: what was reported is not even watched.
  await cards(...ids);
  expect(watched.size).toBe(19);
  const { unmount } = await cards('one-more');
  [...ids.slice(2), 'one-more'].forEach((id) => {
    show(id, 1);
  });
  await pass(1100);
  expect(sent[1]).toHaveLength(20);
  unmount();
});

it('sends what it has when the page is hidden, and does not count a card nobody looks at', async () => {
  await cards('read', 'glimpsed');
  show('read', 1);
  await pass(1100);
  show('glimpsed', 1);
  await pass(300);
  turnTab('hidden');
  await pass(0);
  expect(sent).toEqual([['read']]);
  await pass(20_000);
  expect(sent).toHaveLength(1);
  // Back on the tab, the look begins anew.
  turnTab('visible');
  await pass(900);
  fireEvent(window, new Event('pagehide'));
  await pass(0);
  expect(sent).toHaveLength(1);
  await pass(6000);
  expect(sent[1]).toEqual(['glimpsed']);
});

it('reports nothing for whoever asks not to be tracked', async () => {
  Object.defineProperty(navigator, 'globalPrivacyControl', { configurable: true, value: true });
  await cards('private');
  expect(watched.size).toBe(0);
  await pass(10_000);
  expect(sent).toEqual([]);
});

it('goes on after a failure and does not repeat it', async () => {
  const failed = vi.fn();
  process.on('unhandledRejection', failed);
  answer = () => Promise.reject(new TypeError('offline'));
  await cards('first', 'second');
  show('first', 1);
  await pass(7000);
  answer = () => Promise.resolve(new Response('{}', { status: 429 }));
  show('second', 1);
  await pass(7000);
  expect(sent).toEqual([['first'], ['second']]);
  expect(failed).not.toHaveBeenCalled();
  process.off('unhandledRejection', failed);
});

it('in the literary Tinder counts only the card on top', async () => {
  const { LiteraryTinder } = await import('@/features/discovery/LiteraryTinder');
  const deck = ['a', 'b', 'c'].map(
    (id) =>
      ({
        id,
        slug: id,
        title: `Твір ${id}`,
        author: { slug: 'ada', alias: 'Ада', appearance: {} },
        category: null,
        tags: [],
        liked: false,
        minutes: 1,
        excerpt: '',
        summary: '',
      }) as unknown as Work,
  );
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter>
        <LiteraryTinder works={deck} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await pass(50);
  const top = () => screen.getByRole('article', { name: /Твір/ });
  const look = () => {
    act(() => watched.get(top())?.(1));
  };
  // The cards under it, and the text already loaded for the next one, are not watched.
  expect([...watched.keys()]).toEqual([top()]);
  look();
  await pass(1100);
  // The next one is turned past at once.
  fireEvent.click(screen.getByRole('button', { name: 'Далі' }));
  await pass(300);
  expect(top()).toHaveAccessibleName('Твір b, Ада');
  look();
  await pass(200);
  fireEvent.click(screen.getByRole('button', { name: 'Далі' }));
  await pass(300);
  expect(top()).toHaveAccessibleName('Твір c, Ада');
  await pass(10_000);
  expect(sent).toEqual([['a']]);
});
