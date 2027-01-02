import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { whenQuiet } from './preload';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

const run = () => vi.fn(() => Promise.resolve());

it('waits for the data of the open page before loading what may be needed later', () => {
  let busy = true;
  const later = run();
  whenQuiet(later, () => busy);
  vi.advanceTimersByTime(10_000);
  expect(later).not.toHaveBeenCalled();

  busy = false;
  vi.advanceTimersByTime(2000);
  expect(later).toHaveBeenCalledTimes(1);
});

it('waits for pictures in sight, but not for those below', () => {
  const image = document.createElement('img');
  let top = 100;
  let complete = false;
  Object.defineProperty(image, 'complete', { get: () => complete });
  image.getBoundingClientRect = () => new DOMRect(0, top, 40, 40);
  document.body.append(image);

  const later = run();
  whenQuiet(later, () => false);
  vi.advanceTimersByTime(5000);
  expect(later).not.toHaveBeenCalled();
  complete = true;
  vi.advanceTimersByTime(2000);
  expect(later).toHaveBeenCalledTimes(1);

  complete = false;
  top = 5000;
  const next = run();
  whenQuiet(next, () => false);
  vi.advanceTimersByTime(2000);
  expect(next).toHaveBeenCalledTimes(1);
});

it('does nothing once it was stopped', () => {
  const later = run();
  whenQuiet(later, () => false)();
  vi.advanceTimersByTime(5000);
  expect(later).not.toHaveBeenCalled();
});
