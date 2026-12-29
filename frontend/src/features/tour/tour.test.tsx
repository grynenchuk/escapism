import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createQueryClient } from '@/app/queryClient';
import type { Me } from '@/features/auth/session';

import { stepsFor } from './steps';
import { Tour } from './Tour';

const NEWCOMER: Me = {
  id: '6f1c',
  email: 'lesia@example.com',
  email_verified: true,
  has_password: true,
  has_google: false,
  alias: 'Леся',
  slug: 'lesia',
  is_public: true,
  bio: '',
  social_url: '',
  roles: ['reader'],
  permissions: ['work.create'],
  may_publish_directly: false,
  appearance: {},
  premium_until: null,
  toured: false,
  editorial_ok: false,
  hide_online: false,
};

let sent: unknown[] = [];

beforeEach(() => {
  sent = [];
  sessionStorage.clear();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (request: Request) => {
      sent.push(await request.json());
      return new Response(JSON.stringify({ ...NEWCOMER, toured: true }), {
        headers: { 'Content-Type': 'application/json' },
      });
    }),
  );
  // Nothing has a size in jsdom, and the tour lights up only what can be seen.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(
    DOMRect.fromRect({ x: 10, y: 10, width: 100, height: 40 }),
  );
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function show(me: Me, asked = false) {
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <MemoryRouter initialEntries={['/reader']}>
        <nav className="feed-rail">
          <Link to="/read">Читати</Link>
        </nav>
        <Tour me={me} asked={asked} onClose={() => undefined} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('the first walk through the site', () => {
  it('is offered to a newcomer, and a refusal is remembered', async () => {
    show(NEWCOMER);
    expect(screen.getByRole('dialog', { name: 'Вітаємо, Леся!' })).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Не зараз' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => {
      expect(sent).toEqual([{ finished: false }]);
    });
  });

  it('is not offered again, but can be asked for', () => {
    show({ ...NEWCOMER, toured: true }).unmount();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    show({ ...NEWCOMER, toured: true }, true);
    expect(screen.getByRole('dialog')).toBeVisible();
  });

  it('goes on when the lit element is pressed, and pays at the end', async () => {
    show(NEWCOMER);
    await userEvent.click(screen.getByRole('button', { name: 'Почати прогулянку' }));
    await userEvent.click(screen.getByRole('button', { name: 'Далі' }));
    expect(await screen.findByText('Натисни «Читати»')).toBeVisible();
    await userEvent.click(screen.getByRole('link', { name: 'Читати' }));
    expect(await screen.findByRole('dialog', { name: 'Знайди своє' })).toBeVisible();
    for (let left = stepsFor(NEWCOMER).length - 3; left > 0; left -= 1)
      await userEvent.click(screen.getByRole('button', { name: 'Далі' }));
    await userEvent.click(screen.getByRole('button', { name: 'Забрати подарунок' }));
    await waitFor(() => {
      expect(sent).toEqual([{ finished: true }]);
    });
  });

  it('does not take the home page for the section whose address begins the same', () => {
    const find = stepsFor(NEWCOMER).find(({ id }) => id === 'to-read')?.find ?? '';
    document.body.innerHTML =
      '<nav class="feed-tabs"><a href="/reader">Головна</a><a href="/read">Читати</a></nav>';
    expect(document.querySelector(find)).toHaveTextContent('Читати');
    document.body.innerHTML = '';
  });

  it('stops at Escape', async () => {
    show(NEWCOMER);
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('tells those who cannot write yet how to begin, instead of leading them there', () => {
    const steps = stepsFor({ ...NEWCOMER, permissions: [] });
    expect(steps.some(({ path }) => path === '/author')).toBe(false);
    expect(steps.find(({ id }) => id === 'menu')?.text).toContain('Відкрий профіль');
  });
});
