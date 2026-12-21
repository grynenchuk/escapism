import {
  type InfiniteData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';

import { useMe } from '@/features/auth/session';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';

/*
 * Everything social reads and writes: the feed, threads, likes, notifications and conversations.
 * Pages use these hooks; nothing else calls the social endpoints.
 */

export type Post = components['schemas']['PostOut'];
export type FeedPage = components['schemas']['FeedPage'];
export type Thread = components['schemas']['ThreadOut'];
export type Notification = components['schemas']['NotificationOut'];
export type Conversation = components['schemas']['ConversationOut'];
export type ChatMessage = components['schemas']['MessageOut'];

/* ---------------------------------------------------------------- feed and posts */

/** Comments on one work, best first or newest first. */
export function useWorkDiscussion(slug: string, sort: 'top' | 'new') {
  return useInfiniteQuery({
    queryKey: ['work-discussion', slug, sort],
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET('/api/v1/works/{slug}/discussion', {
          params: {
            path: { slug },
            query: { sort, limit: 30, ...(pageParam ? { before: pageParam } : {}) },
          },
        }),
      ),
    initialPageParam: '',
    getNextPageParam: (last) => last.next ?? undefined,
  });
}

/** Every discussion that opens a thread, about a work or a literary topic. */
export function useDiscussions() {
  return useInfiniteQuery({
    queryKey: ['discussions'],
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET('/api/v1/discussions', {
          params: { query: { limit: 20, ...(pageParam ? { before: pageParam } : {}) } },
        }),
      ),
    initialPageParam: '',
    getNextPageParam: (last) => last.next ?? undefined,
  });
}

export function useAuthorPosts(slug: string, replies: boolean) {
  return useInfiniteQuery({
    queryKey: ['author-posts', slug, replies],
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET('/api/v1/authors/{slug}/posts', {
          params: {
            path: { slug },
            query: { replies, limit: 20, ...(pageParam ? { before: pageParam } : {}) },
          },
        }),
      ),
    initialPageParam: '',
    getNextPageParam: (last) => last.next ?? undefined,
  });
}

export function useThread(id: string) {
  return useQuery({
    queryKey: ['thread', id],
    queryFn: () =>
      unwrap(api.GET('/api/v1/posts/{post_id}', { params: { path: { post_id: id } } })),
    enabled: Boolean(id),
  });
}

/** Applies a change to one post wherever it is cached: feeds, profiles and threads. */
function patchPost(
  client: ReturnType<typeof useQueryClient>,
  id: string,
  change: (post: Post) => Post,
) {
  const apply = (post: Post) => (post.id === id ? change(post) : post);
  for (const key of [['feed'], ['author-posts'], ['work-discussion'], ['discussions']]) {
    client.setQueriesData<InfiniteData<FeedPage>>({ queryKey: key }, (data) =>
      data
        ? {
            ...data,
            pages: data.pages.map((page) => ({ ...page, items: page.items.map(apply) })),
          }
        : data,
    );
  }
  client.setQueriesData<Thread>({ queryKey: ['thread'] }, (data) =>
    data
      ? {
          ancestors: data.ancestors.map(apply),
          post: apply(data.post),
          replies: data.replies.map(apply),
        }
      : data,
  );
}

/** Like or unlike, shown at once and put back if the server refuses. */
export function useLike() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, like }: { id: string; like: boolean }) =>
      like
        ? unwrap(api.PUT('/api/v1/posts/{post_id}/like', { params: { path: { post_id: id } } }))
        : unwrap(api.DELETE('/api/v1/posts/{post_id}/like', { params: { path: { post_id: id } } })),
    onMutate: ({ id, like }) => {
      patchPost(client, id, (post) => ({
        ...post,
        liked: like,
        like_count: Math.max(0, post.like_count + (like ? 1 : -1)),
      }));
    },
    onError: (_error, { id, like }) => {
      patchPost(client, id, (post) => ({
        ...post,
        liked: !like,
        like_count: Math.max(0, post.like_count + (like ? -1 : 1)),
      }));
    },
  });
}

export function useCreatePost() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      body: string;
      parent_id?: string;
      work_slug?: string;
      quote?: string;
      topic?: string;
    }) =>
      unwrap(api.POST('/api/v1/posts', { body: { ...body, kind: 'post', status: 'published' } })),
    onSuccess: async (post) => {
      if (post.parent_id)
        patchPost(client, post.parent_id, (p) => ({ ...p, reply_count: p.reply_count + 1 }));
      await Promise.all([
        client.invalidateQueries({ queryKey: ['feed'] }),
        client.invalidateQueries({ queryKey: ['discussions'] }),
        post.work
          ? client.invalidateQueries({ queryKey: ['work-discussion', post.work.slug] })
          : null,
        client.invalidateQueries({ queryKey: ['author-posts', post.author.slug] }),
        client.invalidateQueries({ queryKey: ['author', post.author.slug] }),
        post.parent_id ? client.invalidateQueries({ queryKey: ['thread'] }) : null,
      ]);
    },
  });
}

export function useDeletePost() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      unwrap(api.DELETE('/api/v1/posts/{post_id}', { params: { path: { post_id: id } } })),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ['feed'] }),
        client.invalidateQueries({ queryKey: ['discussions'] }),
        client.invalidateQueries({ queryKey: ['work-discussion'] }),
        client.invalidateQueries({ queryKey: ['author-posts'] }),
        client.invalidateQueries({ queryKey: ['thread'] }),
        client.invalidateQueries({ queryKey: ['author'] }),
      ]);
    },
  });
}

/* ---------------------------------------------------------------- counts and notifications */

/** Unread notifications and messages for the badges, refreshed every half minute and on focus. */
export function useCounts() {
  const signedIn = Boolean(useMe().data);
  const query = useQuery({
    queryKey: ['counts'],
    queryFn: () => unwrap(api.GET('/api/v1/me/counts')),
    enabled: signedIn,
    refetchInterval: 30_000,
  });
  return { notifications: query.data?.notifications ?? 0, messages: query.data?.messages ?? 0 };
}

export function useNotifications() {
  return useQuery({
    queryKey: ['notifications'],
    queryFn: () => unwrap(api.GET('/api/v1/notifications', { params: { query: { limit: 80 } } })),
    refetchInterval: 60_000,
  });
}

export function useReadNotifications() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (ids?: string[]) =>
      unwrap(api.POST('/api/v1/notifications/read', { body: ids ? { ids } : {} })),
    onMutate: (ids) => {
      client.setQueryData<Notification[]>(['notifications'], (data) =>
        data?.map((note) => (!ids || ids.includes(note.id) ? { ...note, read: true } : note)),
      );
    },
    onSettled: () => client.invalidateQueries({ queryKey: ['counts'] }),
  });
}

/** Notifications of one kind about one post (or follows) on the same day, shown as one row. */
export interface NoteGroup {
  key: string;
  kind: Notification['kind'];
  notes: Notification[];
  read: boolean;
  latest: string;
}

export function groupNotifications(notes: Notification[]): NoteGroup[] {
  const groups = new Map<string, NoteGroup>();
  for (const note of notes) {
    const day = note.created_at.slice(0, 10);
    // Replies are kept apart: each one has its own text worth reading.
    const key = note.kind === 'reply' ? note.id : `${note.kind}|${note.post_id ?? ''}|${day}`;
    const group = groups.get(key);
    if (group) {
      group.notes.push(note);
      group.read &&= note.read;
    } else {
      groups.set(key, {
        key,
        kind: note.kind,
        notes: [note],
        read: note.read,
        latest: note.created_at,
      });
    }
  }
  return [...groups.values()];
}

/* ---------------------------------------------------------------- conversations */

export function useConversations() {
  return useQuery({
    queryKey: ['conversations'],
    queryFn: () => unwrap(api.GET('/api/v1/conversations')),
    refetchInterval: 20_000,
  });
}

export function useConversation(id: string) {
  return useQuery({
    queryKey: ['conversation', id],
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/conversations/{conversation_id}', {
          params: { path: { conversation_id: id } },
        }),
      ),
    enabled: Boolean(id),
  });
}

export function useMessages(id: string) {
  return useQuery({
    queryKey: ['messages', id],
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/conversations/{conversation_id}/messages', {
          params: { path: { conversation_id: id }, query: { limit: 100 } },
        }),
      ),
    enabled: Boolean(id),
    // An open conversation checks for answers often; the list and badges less so.
    refetchInterval: 5_000,
  });
}

export function useOpenConversation() {
  return useMutation({
    mutationFn: (slug: string) => unwrap(api.POST('/api/v1/conversations', { body: { slug } })),
  });
}

export function useSendMessage(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: string) =>
      unwrap(
        api.POST('/api/v1/conversations/{conversation_id}/messages', {
          params: { path: { conversation_id: id } },
          body: { body },
        }),
      ),
    onSuccess: (message) => {
      client.setQueryData<ChatMessage[]>(['messages', id], (data) => [...(data ?? []), message]);
      void client.invalidateQueries({ queryKey: ['conversations'] });
    },
  });
}

export function useEditMessage(conversationId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ messageId, body }: { messageId: string; body: string }) =>
      unwrap(
        api.PATCH('/api/v1/conversations/{conversation_id}/messages/{message_id}', {
          params: { path: { conversation_id: conversationId, message_id: messageId } },
          body: { body },
        }),
      ),
    onSuccess: (edited) => {
      client.setQueryData<ChatMessage[]>(['messages', conversationId], (data) =>
        data?.map((message) => (message.id === edited.id ? edited : message)),
      );
      void client.invalidateQueries({ queryKey: ['conversations'] });
    },
  });
}

export function useReadConversation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      unwrap(
        api.POST('/api/v1/conversations/{conversation_id}/read', {
          params: { path: { conversation_id: id } },
        }),
      ),
    onMutate: (id) => {
      client.setQueryData<Conversation[]>(['conversations'], (data) =>
        data?.map((chat) => (chat.id === id ? { ...chat, unread: 0 } : chat)),
      );
    },
    onSettled: () => client.invalidateQueries({ queryKey: ['counts'] }),
  });
}

/* ---------------------------------------------------------------- time */

const relative = new Intl.RelativeTimeFormat('uk', { numeric: 'auto', style: 'short' });

/** "5 хв", "3 год", "вчора", then a date: short enough for a post header. */
export function since(iso: string): string {
  const seconds = (Date.now() - Date.parse(iso)) / 1000;
  if (seconds < 60) return 'щойно';
  if (seconds < 3600) return `${String(Math.floor(seconds / 60))} хв`;
  if (seconds < 86_400) return `${String(Math.floor(seconds / 3600))} год`;
  if (seconds < 86_400 * 7) return relative.format(-Math.floor(seconds / 86_400), 'day');
  return new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'short' }).format(
    Date.parse(iso),
  );
}

export function clock(iso: string): string {
  return new Intl.DateTimeFormat('uk-UA', { hour: '2-digit', minute: '2-digit' }).format(
    Date.parse(iso),
  );
}

export function dayLabel(iso: string): string {
  const day = new Date(iso).toDateString();
  if (day === new Date().toDateString()) return 'Сьогодні';
  if (day === new Date(Date.now() - 86_400_000).toDateString()) return 'Вчора';
  return new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'long' }).format(
    Date.parse(iso),
  );
}
