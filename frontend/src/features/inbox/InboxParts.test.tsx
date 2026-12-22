import { describe, expect, it } from 'vitest';

import type { Notification } from '@/features/social/social';

import { targetOf } from './InboxParts';

const note = (over: Partial<Notification>): Notification => ({
  id: Math.random().toString(36),
  kind: 'like',
  actor: { alias: 'Марта', slug: 'marta', appearance: {} },
  created_at: '2026-12-14T10:00:00Z',
  read: false,
  post_id: 'p1',
  snippet: 'Текст',
  work_slug: null,
  work_title: null,
  group_key: 'g',
  actors: [],
  count: 1,
  subject: '',
  note: '',
  link: null,
  target: { type: 'post', id: 'p1', slug: null, title: null },
  ...over,
});

describe('targetOf', () => {
  const community = { type: 'community' as const, id: 'c1', slug: 'verse', title: 'Клуб' };

  it('opens the post for what was said about a post, even inside a community', () => {
    expect(targetOf(note({ kind: 'mention', target: community }))).toBe('/posts/p1');
  });

  it('opens the community chat for a mention made there, and the post for one made in a post', () => {
    expect(targetOf(note({ kind: 'mention', post_id: null, target: community }))).toBe(
      '/messages/c/verse',
    );
  });

  it('opens the community, event or contest for invitations and news', () => {
    expect(targetOf(note({ kind: 'community_invite', post_id: null, target: community }))).toBe(
      '/communities/verse',
    );
    expect(
      targetOf(
        note({
          kind: 'contest_results',
          post_id: null,
          target: { type: 'contest', id: 'k1', slug: 'autumn', title: 'Осінь' },
        }),
      ),
    ).toBe('/contests/autumn');
  });
});
