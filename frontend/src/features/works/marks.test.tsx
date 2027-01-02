import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { createQueryClient } from '@/app/queryClient';

import { useWorkMarks } from './marks';

function json(status: number, body: unknown): Response {
  return new Response(body === null ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/** A server with one work, whose like is answered when the test says so. */
function server(me: Response) {
  const asked: string[] = [];
  let answer: (response: Response) => void = () => undefined;
  vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
    const request = input instanceof Request ? input : new Request(input);
    const key = `${request.method} ${new URL(request.url).pathname}`;
    asked.push(key);
    if (key === 'GET /api/v1/me') return Promise.resolve(me.clone());
    if (key === 'GET /api/v1/works/virsh/marks')
      return Promise.resolve(json(200, { liked: false, saved: true }));
    if (key === 'PUT /api/v1/works/virsh/like')
      return new Promise<Response>((resolve) => {
        answer = resolve;
      });
    return Promise.resolve(json(401, { error: { code: 'not_authenticated', message: '' } }));
  });
  return {
    asked,
    answer: (response: Response) => {
      answer(response);
    },
  };
}

function Buttons() {
  const { liked, saved, toggleLike } = useWorkMarks('virsh');
  return (
    <>
      <button type="button" aria-pressed={liked} onClick={toggleLike}>
        like
      </button>
      <button type="button" aria-pressed={saved}>
        save
      </button>
    </>
  );
}

function open() {
  render(
    <QueryClientProvider client={createQueryClient()}>
      <Buttons />
    </QueryClientProvider>,
  );
}

function Card({ liked }: { liked: boolean }) {
  const marks = useWorkMarks('virsh', { liked, saved: false, reposted: false });
  return (
    <button type="button" aria-pressed={marks.liked}>
      like
    </button>
  );
}

const button = (name: string) => screen.getByRole('button', { name });

describe('the marks of a work', () => {
  it('shows a like at once and takes it back when the server refuses', async () => {
    const { asked, answer } = server(json(200, { alias: 'Леся', appearance: {} }));
    open();
    await waitFor(() => {
      expect(button('save')).toHaveAttribute('aria-pressed', 'true');
    });
    await userEvent.click(button('like'));
    await waitFor(() => {
      expect(button('like')).toHaveAttribute('aria-pressed', 'true');
    });
    expect(asked).toContain('PUT /api/v1/works/virsh/like');
    answer(json(500, { error: { code: 'server_error', message: '' } }));
    await waitFor(() => {
      expect(button('like')).toHaveAttribute('aria-pressed', 'false');
    });
    expect(button('save')).toHaveAttribute('aria-pressed', 'true');
  });

  it('shows a like in the same moment, before anything is sent', async () => {
    server(json(200, { alias: 'Леся', appearance: {} }));
    open();
    await waitFor(() => {
      expect(button('save')).toHaveAttribute('aria-pressed', 'true');
    });
    fireEvent.click(button('like'));
    // Only the screen is let through; no answer and no request is waited for.
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(button('like')).toHaveAttribute('aria-pressed', 'true');
  });

  it('turns each of two quick taps over, though the page was not drawn between them', async () => {
    const { asked, answer } = server(json(200, { alias: 'Леся', appearance: {} }));
    open();
    await waitFor(() => {
      expect(button('save')).toHaveAttribute('aria-pressed', 'true');
    });
    act(() => {
      button('like').click();
      button('like').click();
    });
    await waitFor(() => {
      expect(asked).toContain('PUT /api/v1/works/virsh/like');
    });
    answer(json(200, null));
    await waitFor(() => {
      expect(asked).toContain('DELETE /api/v1/works/virsh/like');
    });
    expect(asked.filter((key) => key.endsWith('/like'))).toHaveLength(2);
    expect(button('like')).toHaveAttribute('aria-pressed', 'false');
  });

  it('keeps the last of several taps on screen and goes back to what the server has', async () => {
    const { asked, answer } = server(json(200, { alias: 'Леся', appearance: {} }));
    open();
    await waitFor(() => {
      expect(button('save')).toHaveAttribute('aria-pressed', 'true');
    });
    const seen: (string | null)[] = [];
    const watch = new MutationObserver(() => {
      seen.push(button('like').getAttribute('aria-pressed'));
    });
    watch.observe(button('like'), { attributes: true });
    for (let tap = 0; tap < 3; tap += 1) await userEvent.click(button('like'));
    const puts = () => asked.filter((key) => key === 'PUT /api/v1/works/virsh/like').length;
    // The first and the second are refused while the third still waits: the heart does not flicker.
    answer(json(500, { error: { code: 'server_error', message: '' } }));
    await waitFor(() => {
      expect(puts()).toBe(2);
    });
    expect(button('like')).toHaveAttribute('aria-pressed', 'true');
    expect(seen).toEqual(['true', 'false', 'true']);
    answer(json(500, { error: { code: 'server_error', message: '' } }));
    await waitFor(() => {
      expect(button('like')).toHaveAttribute('aria-pressed', 'false');
    });
    watch.disconnect();
  });

  it('leaves a card of a list to the list, and follows what the list says anew', async () => {
    const { asked } = server(json(200, { alias: 'Леся', appearance: {} }));
    const client = createQueryClient();
    const view = (liked: boolean) => (
      <QueryClientProvider client={client}>
        <Card liked={liked} />
      </QueryClientProvider>
    );
    // Kept from long ago, as after a time away from the page.
    client.setQueryData(
      ['work-marks', 'virsh'],
      { liked: false, saved: false, reposted: false },
      { updatedAt: 1 },
    );
    const { rerender } = render(view(false));
    await waitFor(() => {
      expect(asked).toContain('GET /api/v1/me');
    });
    rerender(view(true));
    await waitFor(() => {
      expect(button('like')).toHaveAttribute('aria-pressed', 'true');
    });
    expect(asked).not.toContain('GET /api/v1/works/virsh/marks');
  });

  it('asks nothing about a guest', async () => {
    const { asked } = server(json(401, { error: { code: 'not_authenticated', message: '' } }));
    open();
    await waitFor(() => {
      expect(asked).toContain('GET /api/v1/me');
    });
    expect(asked).not.toContain('GET /api/v1/works/virsh/marks');
  });
});
