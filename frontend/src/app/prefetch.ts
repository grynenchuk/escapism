import { noop, type QueryClient } from '@tanstack/react-query';

import { api, unwrap } from '@/shared/api/client';

/**
 * The data behind a link, asked for while the link is only pointed at, so that the page opens filled.
 * Each key and request is the very one its page uses; a fresh answer is not asked for again.
 * Only a work differs: see below.
 */
export function prefetchData(client: QueryClient, pathname: string): void {
  const [, section, id, more] = pathname.split('/');
  if (more !== undefined) return;
  if (section === 'works' && id) prefetchWork(client, id);
  else if (section === 'communities' && id && id !== 'new')
    client
      .query({
        queryKey: ['community', id],
        queryFn: () =>
          unwrap(api.GET('/api/v1/communities/{slug}', { params: { path: { slug: id } } })),
      })
      .catch(noop);
  else if (section === 'posts' && id)
    client
      .query({
        queryKey: ['thread', id],
        queryFn: () =>
          unwrap(api.GET('/api/v1/posts/{post_id}', { params: { path: { post_id: id } } })),
      })
      .catch(noop);
  else if (section === 'shop' && !id)
    client
      .query({
        queryKey: ['shop'],
        queryFn: () => unwrap(api.GET('/api/v1/shop')),
      })
      .catch(noop);
}

/**
 * The server counts a view when it gives out a work, and a link pointed at is not a work opened: this request
 * says so. What it brought shows at once, but counts as old, so that opening the work still asks for it.
 */
function prefetchWork(client: QueryClient, slug: string): void {
  const queryKey = ['work', slug];
  if (client.getQueryData(queryKey)) return;
  let asked = false;
  client
    .query({
      queryKey,
      queryFn: () => {
        asked = true;
        return unwrap(
          api.GET('/api/v1/works/{slug}', { params: { path: { slug }, query: { ahead: true } } }),
        );
      },
    })
    .then(() => (asked ? client.invalidateQueries({ queryKey, exact: true }) : undefined))
    .catch(noop);
}
