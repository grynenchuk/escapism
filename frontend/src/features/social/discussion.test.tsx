import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createQueryClient } from '@/app/queryClient';
import { routes } from '@/app/routes';

import { WorkDiscussion } from './WorkDiscussion';

const ME = {
  id: '6f1c',
  email: 'lesia@example.com',
  email_verified: true,
  has_password: true,
  has_google: false,
  alias: 'Леся',
  slug: 'lesia',
  is_public: true,
  bio: '',
  roles: ['reader'],
  permissions: [],
  may_publish_directly: false,
  appearance: {},
};

const post = (id: string, over: object = {}) => ({
  id,
  kind: 'post',
  title: null,
  body: id,
  status: 'published',
  created_at: '2026-12-20T00:00:00Z',
  published_at: '2026-12-20T00:00:00Z',
  edited_at: null,
  pinned: false,
  author: { alias: 'Остап', slug: 'ostap', appearance: {} },
  parent_id: null,
  root_id: null,
  reply_to: null,
  community: null,
  event: null,
  work: null,
  quote: null,
  topic: id,
  contest: null,
  link_url: null,
  media: [],
  tags: [],
  mentions: [],
  like_count: 0,
  reactions: {},
  my_reaction: null,
  reply_count: 0,
  liked: false,
  mine: false,
  can_delete: false,
  can_pin: false,
  ...over,
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const missing = () => json({ error: { code: 'not_found', message: 'Немає', fields: {} } }, 404);

function serve(answer: (method: string, url: URL) => Response | Promise<Response> | undefined) {
  const asked: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
    const request = input instanceof Request ? input : new Request(input);
    const url = new URL(request.url);
    asked.push(`${request.method} ${url.pathname}${url.search}`);
    if (url.pathname === '/api/v1/me') return Promise.resolve(json(ME));
    return Promise.resolve(answer(request.method, url) ?? missing());
  });
  return asked;
}

function open(where: string, element?: React.ReactNode) {
  const router = createMemoryRouter(element ? [{ path: '*', element }] : routes, {
    initialEntries: [where],
  });
  const client = createQueryClient();
  client.setQueryData(['me'], ME);
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', undefined);
  Element.prototype.scrollIntoView = vi.fn();
});

describe('numbers of a discussion', () => {
  it('counts all comments on a work in either order', async () => {
    serve((_method, url) =>
      url.pathname.endsWith('/discussion')
        ? json(
            url.searchParams.get('sort') === 'top'
              ? { items: [post('a'), post('b')], next: null, total: 12 }
              : { items: [post('b')], next: '2026-12-20T00:00:00Z', total: 12 },
          )
        : undefined,
    );
    open(
      '/',
      <WorkDiscussion slug="sea" guest gate={vi.fn()} quote={null} onClearQuote={vi.fn()} />,
    );
    const heading = await screen.findByRole('heading', { name: 'Обговорення 12' });
    await userEvent.setup().click(screen.getByRole('tab', { name: 'Найкращі' }));
    // Neither while the other order loads nor after.
    expect(heading).toHaveTextContent('Обговорення 12');
    expect(await screen.findByText('a')).toBeInTheDocument();
    expect(heading).toHaveTextContent('Обговорення 12');
  });

  it('shows one post with the same numbers in every view', async () => {
    let replies = 1;
    serve((_method, url) =>
      url.pathname === '/api/v1/discussions'
        ? json({ items: [post('Сонет', { reply_count: replies })], next: null })
        : undefined,
    );
    open('/discussions?view=new');
    const user = userEvent.setup();
    expect(await screen.findByRole('button', { name: 'Показати відповідь' })).toBeInTheDocument();
    // Somebody answered meanwhile; the next view already knows.
    replies = 4;
    await user.click(screen.getByRole('button', { name: 'Популярне' }));
    expect(await screen.findByText('Показати відповіді · 4')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Нове' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Нове' })).toHaveAttribute('aria-pressed', 'true');
    });
    expect(screen.getByText('Показати відповіді · 4')).toBeInTheDocument();
  });
});

it('takes a refused reaction back in the lists', async () => {
  serve((method, url) => {
    if (url.pathname === '/api/v1/discussions') return json({ items: [post('Сонет')], next: null });
    if (method === 'PUT') return json({ error: { code: 'forbidden', message: 'Ні' } }, 403);
    return undefined;
  });
  open('/discussions?view=new');
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Вподобати' }));
  await waitFor(() => {
    expect(screen.getByRole('button', { name: 'Вподобати' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });
  expect(screen.queryByRole('button', { name: 'Прибрати вподобання' })).not.toBeInTheDocument();
});

describe('answers', () => {
  const thread = {
    ancestors: [],
    post: post('Сонет', { reply_count: 1 }),
    replies: [post('Згоден', { parent_id: 'Сонет', topic: null })],
  };

  it('asks for the answers once, before the button is pressed', async () => {
    const asked = serve((_method, url) =>
      url.pathname === '/api/v1/discussions'
        ? json({ items: [thread.post], next: null })
        : url.pathname.startsWith('/api/v1/posts/')
          ? json(thread)
          : undefined,
    );
    const threads = () => asked.filter((one) => one.includes('/posts/'));
    open('/discussions?view=new');
    const user = userEvent.setup();
    const toggle = await screen.findByRole('button', { name: 'Показати відповідь' });
    expect(threads()).toHaveLength(0);
    await user.hover(toggle);
    await waitFor(() => {
      expect(threads()).toHaveLength(1);
    });
    await user.click(toggle);
    expect(await screen.findByText('Згоден')).toBeInTheDocument();
    expect(threads()).toHaveLength(1);
  });

  it('shows a known post at once while its answers load', async () => {
    let answer: (response: Response) => void = () => undefined;
    serve((_method, url) =>
      url.pathname === '/api/v1/discussions'
        ? json({ items: [thread.post], next: null })
        : url.pathname.startsWith('/api/v1/posts/')
          ? new Promise<Response>((resolve) => {
              answer = resolve;
            })
          : undefined,
    );
    const router = open('/discussions?view=new');
    await screen.findByRole('button', { name: 'Показати відповідь' });
    await router.navigate('/posts/Сонет', { state: { marked: true } });
    const label = await screen.findByText('Відповіді · 1');
    const page = label.closest<HTMLElement>('.sp-column');
    expect(page?.querySelector('.sp-focused')).toHaveClass('is-marked');
    expect(screen.queryByText('Згоден')).not.toBeInTheDocument();
    answer(json(thread));
    expect(await within(page ?? document.body).findByText('Згоден')).toBeInTheDocument();
  });
});
