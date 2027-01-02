import { QueryClientProvider, useQuery } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { api, unwrap } from '@/shared/api/client';

import { prefetchData } from './prefetch';
import { createQueryClient } from './queryClient';

/** What the server was asked for; it counts a view for every one without `ahead`. */
let asked: string[];
let arrive: (() => void)[];

beforeEach(() => {
  asked = [];
  arrive = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((request: Request) => {
      const { pathname, search } = new URL(request.url);
      asked.push(pathname.replace('/api/v1', '') + search);
      return new Promise<Response>((done) => {
        arrive.push(() => {
          done(Response.json({ title: 'Сніг' }));
        });
      });
    }),
  );
});

/** Asks for a work as its page and its window do. */
function Opened() {
  const query = useQuery({
    queryKey: ['work', 'snih'],
    queryFn: () => unwrap(api.GET('/api/v1/works/{slug}', { params: { path: { slug: 'snih' } } })),
  });
  return <p>{query.data?.title ?? 'Чекаємо'}</p>;
}
const open = (client: ReturnType<typeof createQueryClient>) =>
  render(
    <QueryClientProvider client={client}>
      <Opened />
    </QueryClientProvider>,
  );

it('asks for a work pointed at once, without a view, and for the opened one again', async () => {
  const client = createQueryClient();
  prefetchData(client, '/works/snih');
  prefetchData(client, '/works/snih');
  arrive[0]?.();
  await waitFor(() => {
    expect(client.getQueryState(['work', 'snih'])?.isInvalidated).toBe(true);
  });
  prefetchData(client, '/works/snih');
  expect(asked).toEqual(['/works/snih?ahead=true']);

  open(client);
  // It opens filled.
  expect(screen.getByText('Сніг')).toBeInTheDocument();
  await waitFor(() => {
    expect(asked).toEqual(['/works/snih?ahead=true', '/works/snih']);
  });
});

it('counts a work opened before what was asked for ahead has come', async () => {
  const client = createQueryClient();
  prefetchData(client, '/works/snih');
  open(client);
  expect(asked).toEqual(['/works/snih?ahead=true']);
  arrive[0]?.();
  expect(await screen.findByText('Сніг')).toBeInTheDocument();
  await waitFor(() => {
    expect(asked).toEqual(['/works/snih?ahead=true', '/works/snih']);
  });
});
