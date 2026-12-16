import { describe, expect, it } from 'vitest';

import { groupNotifications, type Notification } from '@/features/social/social';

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
  ...over,
});

describe('groupNotifications', () => {
  it('folds likes of one post on one day into a single row, unread while any is unread', () => {
    const groups = groupNotifications([
      note({ actor: { alias: 'Марта', slug: 'marta', appearance: {} } }),
      note({ actor: { alias: 'Остап', slug: 'ostap', appearance: {} }, read: true }),
      note({ post_id: 'p2' }),
    ]);
    expect(groups).toHaveLength(2);
    expect(groups[0]?.notes).toHaveLength(2);
    expect(groups[0]?.read).toBe(false);
  });

  it('keeps every reply apart, since each has its own text', () => {
    const groups = groupNotifications([note({ kind: 'reply' }), note({ kind: 'reply' })]);
    expect(groups).toHaveLength(2);
  });
});
