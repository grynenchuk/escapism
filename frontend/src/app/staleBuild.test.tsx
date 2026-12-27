import { render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, expect, it, vi } from 'vitest';

import { RouteError } from './RouteError';
import { routes } from './routes';
import * as stale from './staleBuild';

const GONE = new TypeError('Failed to fetch dynamically imported module: /assets/Page-old.js');

beforeEach(() => {
  sessionStorage.clear();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

function open(error: Error) {
  const router = createMemoryRouter([
    { path: '/', errorElement: <RouteError />, lazy: () => Promise.reject(error) },
  ]);
  render(<RouterProvider router={router} />);
}

it('opens the page anew when its file belongs to an older release', async () => {
  const reload = vi.spyOn(stale, 'reloadOnce').mockImplementation(() => undefined);
  open(GONE);
  await waitFor(() => {
    expect(reload).toHaveBeenCalled();
  });
  expect(screen.queryByText('Сторінка не відкрилася')).toBeNull();
});

it('does not go round in circles when that did not help', async () => {
  sessionStorage.setItem('esc-reloaded-at', String(Date.now()));
  open(GONE);
  expect(await screen.findByText('Сторінка не відкрилася')).toBeVisible();
});

it('leaves other errors, and a lost connection, to the error screen', () => {
  expect(stale.mayReload(new Error('broken'))).toBe(false);
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  expect(stale.mayReload(GONE)).toBe(false);
});

it('gives every page an error screen', () => {
  expect(routes.filter((route) => !route.errorElement)).toEqual([]);
});
