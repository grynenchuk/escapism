import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { Late } from './Late';

let see: (isIntersecting: boolean, top: number) => void;

beforeEach(() => {
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(tell: (entries: unknown[]) => void) {
        see = (isIntersecting, top) => {
          act(() => {
            tell([{ isIntersecting, boundingClientRect: { top } }]);
          });
        };
      }
      observe() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const extras = (ready: boolean) => <Late ready={ready}>Додаткове</Late>;

it('shows extras at once when they are ready together with the page', () => {
  render(extras(true));
  expect(screen.getByText('Додаткове')).toBeInTheDocument();
});

it('keeps extras that ask again once they are shown', () => {
  const { rerender } = render(extras(true));
  rerender(extras(false));
  expect(screen.getByText('Додаткове')).toBeInTheDocument();
});

it('does not put late extras into what is being read, only where it is out of sight', () => {
  const { rerender } = render(extras(false));
  rerender(extras(true));
  expect(screen.queryByText('Додаткове')).toBeNull();

  see(true, 200);
  expect(screen.queryByText('Додаткове')).toBeNull();
  see(false, 1400);
  expect(screen.getByText('Додаткове')).toBeInTheDocument();

  // Once shown they stay, whether in sight or not.
  see(true, 200);
  expect(screen.getByText('Додаткове')).toBeInTheDocument();
});
