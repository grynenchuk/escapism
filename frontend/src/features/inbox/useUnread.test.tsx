import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

import { useGlow, useUnread } from './useUnread';

const said = (id: string, minute: number, mine = false) => ({
  id,
  mine,
  created_at: `2026-12-30T10:${String(minute).padStart(2, '0')}:00Z`,
});
const READ = '2026-12-30T10:02:00Z';

it('keeps what was new for the whole visit, although it is read at once', () => {
  const list = [said('a', 1), said('b', 3, true), said('c', 4), said('d', 5)];
  const { result, rerender } = renderHook(
    (props: { list: typeof list; since: string | null | undefined; fresh: boolean }) =>
      useUnread('general', props.list, props.since, props.fresh),
    { initialProps: { list, since: undefined as string | null | undefined, fresh: true } },
  );
  // Until it is known where the reading stopped nothing may be marked as read.
  expect(result.current.settled).toBe(false);
  rerender({ list, since: READ, fresh: true });
  expect(result.current).toMatchObject({ first: 'c', ids: ['c', 'd'], settled: true });
  // One's own messages are not new, nor is what comes while the chat is open.
  rerender({ list: [...list, said('e', 9)], since: '2026-12-30T10:09:00Z', fresh: true });
  expect(result.current).toMatchObject({ first: 'c', ids: ['c', 'd'] });
});

it('counts anew once the messages kept from the last visit are read again', () => {
  const { result, rerender } = renderHook(
    ({ list, fresh }) => useUnread('general', list, READ, fresh),
    { initialProps: { list: [said('a', 1)], fresh: false } },
  );
  expect(result.current).toMatchObject({ first: undefined, settled: false });
  rerender({ list: [said('a', 1), said('c', 4)], fresh: true });
  expect(result.current).toMatchObject({ first: 'c', settled: true });
});

it('calls nothing new on the very first visit', () => {
  const { result } = renderHook(() => useUnread('general', [said('a', 1)], null, true));
  expect(result.current).toMatchObject({ ids: [], settled: true });
});

let see: (visible: boolean) => void;
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(report: (entries: { isIntersecting: boolean }[]) => void) {
        see = (isIntersecting) => {
          report([{ isIntersecting }]);
        };
      }
      observe = vi.fn();
      disconnect = vi.fn();
    },
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function Line() {
  const [ref, glow] = useGlow(true);
  return (
    <p ref={ref} className={glow}>
      Нове
    </p>
  );
}

it('lets a new message glow until it was on the screen a while', () => {
  render(<Line />);
  const line = screen.getByText('Нове');
  act(() => {
    see(true);
    vi.advanceTimersByTime(500);
    see(false);
    vi.advanceTimersByTime(5000);
  });
  expect(line).not.toHaveClass('is-seen');
  act(() => {
    see(true);
    vi.advanceTimersByTime(1500);
  });
  expect(line).toHaveClass('is-seen');
});
