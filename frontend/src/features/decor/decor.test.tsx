import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createQueryClient } from '@/app/queryClient';
import { routes } from '@/app/routes';

import type { Decor } from './api';

const OFF: Decor = { snow: { on: false, amount: 'light' }, garland: { on: false, tone: 'warm' } };
const WINTER: Decor = {
  snow: { on: true, amount: 'light' },
  garland: { on: true, tone: 'warm' },
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** A visitor when `permissions` is null. What is saved is what is read next. */
function server(decor: Decor, permissions: string[] | null = null) {
  let kept = decor;
  const saved: unknown[] = [];
  const me = {
    id: 'me',
    alias: 'Леся',
    slug: 'lesia',
    roles: [],
    permissions,
    appearance: {},
  };
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const request = input instanceof Request ? input : new Request(input);
    const { pathname } = new URL(request.url);
    if (pathname === '/api/v1/me') return permissions ? json(200, me) : json(401, { error: {} });
    if (pathname === '/api/v1/decor') return json(200, kept);
    if (pathname === '/api/v1/admin/decor') {
      kept = (await request.json()) as Decor;
      saved.push(kept);
      return json(200, kept);
    }
    return json(404, { error: { code: 'not_found', message: 'Немає' } });
  });
  return saved;
}

function open(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={createQueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

/** Whether the person asked their device for less movement. jsdom has no canvas to draw on. */
function movement(reduced: boolean) {
  vi.stubGlobal('matchMedia', () => ({
    matches: reduced,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
}

const snow = () => document.querySelector('canvas.snow');

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('seasonal decorations', () => {
  it('dress the site for everyone, but never snow over a text', async () => {
    movement(false);
    server(WINTER);
    const router = open('/privacy');
    expect(await screen.findByTestId('garland')).toBeInTheDocument();
    expect(snow()).toBeInTheDocument();
    await router.navigate('/works/some-story');
    await waitFor(() => {
      expect(snow()).not.toBeInTheDocument();
    });
    expect(screen.getByTestId('garland')).toBeInTheDocument();
  });

  it('keep still for those who asked for less movement', async () => {
    movement(true);
    server(WINTER);
    open('/privacy');
    expect(await screen.findByTestId('garland')).toBeInTheDocument();
    expect(snow()).not.toBeInTheDocument();
  });

  it('are turned on and off in the administration', async () => {
    const saved = server(OFF, ['decor.manage']);
    open('/admin/decor');
    const user = userEvent.setup();
    const garland = await screen.findByRole('switch', { name: 'Гірлянда на назві' });
    const save = screen.getByRole('button', { name: 'Зберегти' });
    expect(save).toBeDisabled();

    await user.click(garland);
    await user.click(screen.getByRole('button', { name: 'Різнобарвна' }));
    // Only the sample wears it until it is saved.
    expect(screen.getAllByTestId('garland')).toHaveLength(1);
    await user.click(save);
    await screen.findByText('Оформлення збережено');
    expect(saved).toEqual([{ ...OFF, garland: { on: true, tone: 'festive' } }]);
    // The sample, the rail and the phone's header.
    expect(screen.getAllByTestId('garland')).toHaveLength(3);

    await user.click(garland);
    await user.click(save);
    await waitFor(() => {
      expect(screen.queryByTestId('garland')).not.toBeInTheDocument();
    });
    expect(saved.at(-1)).toEqual({ ...OFF, garland: { on: false, tone: 'festive' } });
  });
});
