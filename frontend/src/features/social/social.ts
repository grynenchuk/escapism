import {
  type InfiniteData,
  type QueryClient,
  infiniteQueryOptions,
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';

import { useMe } from '@/features/auth/session';
import { api, unwrap } from '@/shared/api/client';
import { KEEP_UNSENT, useOutgoing } from '@/shared/api/outgoing';
import type { components } from '@/shared/api/schema';
import { useMessageChanges, useSending, type Written } from '@/features/inbox/messages';

/*
 * Everything social reads and writes: the feed, threads, likes, notifications and conversations.
 * Pages use these hooks; nothing else calls the social endpoints.
 */

export type Post = components['schemas']['PostOut'];
export type PostFriends = components['schemas']['PostFriends'];
export type FeedPage = components['schemas']['FeedPage'];
export type Thread = components['schemas']['ThreadOut'];
export type Notification = components['schemas']['NotificationOut'];
export type Conversation = components['schemas']['ConversationOut'];
export type ChatMessage = components['schemas']['MessageOut'];
export type Media = components['schemas']['MediaOut'];
export type ReactionKind = components['schemas']['ReactionKind'];
export type PostInput = components['schemas']['PostCreate'];
export type PostChange = components['schemas']['PostUpdate'];

/** A community or an event: the places that have posts of their own. */
export interface Space {
  kind: 'community' | 'event';
  slug: string;
}

/** Every cached list that holds posts. */
const LISTS = [['feed'], ['author-posts'], ['work-discussion'], ['discussions'], ['space-posts']];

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

/** Newest first, what gathers attention now, what people the reader follows took part in, or the reader. */
export type DiscussionView = 'new' | 'trending' | 'friends' | 'mine';
export type DiscussionSubject = 'works' | 'topics';

interface DiscussionChoice {
  tag?: string;
  /** Looks through every discussion, whatever the view. */
  q?: string;
  view?: DiscussionView;
  about?: DiscussionSubject | undefined;
}

function discussionsQuery({ tag = '', q = '', view = 'new', about }: DiscussionChoice) {
  return infiniteQueryOptions({
    queryKey: ['discussions', tag, q ? `search:${q}` : view, about ?? 'all'],
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET('/api/v1/discussions', {
          params: {
            query: {
              limit: 20,
              view,
              ...(about ? { about } : {}),
              ...(tag ? { tag } : {}),
              ...(q ? { q } : {}),
              ...(pageParam ? { before: pageParam } : {}),
            },
          },
        }),
      ),
    initialPageParam: '',
    getNextPageParam: (last: FeedPage) => last.next ?? undefined,
  });
}

/** Discussions that open a thread. While another choice loads, the previous list stays in place. */
export function useDiscussions(choice: DiscussionChoice = {}) {
  return useInfiniteQuery({ ...discussionsQuery(choice), placeholderData: keepPreviousData });
}

/** Loads a list the reader is about to open. */
export function usePrefetchDiscussions() {
  const client = useQueryClient();
  return (choice: DiscussionChoice) => {
    client.infiniteQuery(discussionsQuery(choice)).catch(() => undefined);
  };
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
  for (const key of LISTS) {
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
    meta: { free: true },
    scope: { id: 'post-reaction' },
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

type NewPost = Partial<PostInput> & { body: string };

const createPost = (body: NewPost) =>
  unwrap(api.POST('/api/v1/posts', { body: { kind: 'post', status: 'published', ...body } }));

/** Every list a new post belongs to is read again. */
function afterPost(client: QueryClient, post: Post) {
  if (post.parent_id)
    patchPost(client, post.parent_id, (p) => ({ ...p, reply_count: p.reply_count + 1 }));
  return Promise.all([
    client.invalidateQueries({ queryKey: ['feed'] }),
    client.invalidateQueries({ queryKey: ['discussions'] }),
    client.invalidateQueries({ queryKey: ['space-posts'] }),
    client.invalidateQueries({ queryKey: ['my-posts'] }),
    post.work ? client.invalidateQueries({ queryKey: ['work-discussion', post.work.slug] }) : null,
    client.invalidateQueries({ queryKey: ['author-posts', post.author.slug] }),
    // Cards on the authors' pages count the comments.
    client.invalidateQueries({ queryKey: ['author'] }),
    client.invalidateQueries({ queryKey: ['author-works'] }),
    client.invalidateQueries({ queryKey: ['author-reposts'] }),
    post.parent_id ? client.invalidateQueries({ queryKey: ['thread'] }) : null,
  ]);
}

/** A post whose writer waits for the answer: a topic, a draft, a post with pictures. */
export function useCreatePost() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: createPost,
    onSuccess: (post) => afterPost(client, post),
  });
}

const COMMENT = ['comment'];

/** A comment or a reply: `usePendingPosts` shows it at once, the server is told meanwhile. */
export function useSendComment() {
  const client = useQueryClient();
  return useMutation({
    mutationKey: COMMENT,
    gcTime: KEEP_UNSENT,
    scope: { id: 'comment' },
    mutationFn: createPost,
    onSuccess: (post) => {
      const without = (posts: Post[]) => posts.filter((item) => item.id !== post.id);
      if (post.parent_id)
        client.setQueriesData<Thread>({ queryKey: ['thread'] }, (data) =>
          data?.post.id === post.parent_id
            ? { ...data, replies: [...without(data.replies), post] }
            : data,
        );
      else if (post.work)
        client.setQueriesData<InfiniteData<FeedPage>>(
          { queryKey: ['work-discussion', post.work.slug] },
          (data) =>
            data && {
              ...data,
              pages: data.pages.map((page, index) => ({
                ...page,
                items: index ? without(page.items) : [post, ...without(page.items)],
              })),
            },
        );
      void afterPost(client, post);
    },
  });
}

/** One's comments on their way to a work, or replies on their way to a post. */
export function usePendingPosts(to: { work: string } | { parent: string }) {
  return useOutgoing<NewPost>(COMMENT).filter(({ variables }) =>
    'work' in to
      ? !variables.parent_id && variables.work_slug === to.work
      : variables.parent_id === to.parent,
  );
}

/* ---------------------------------------------------------------- communities and events */

/** Posts of one community or event: pinned first, then the newest. */
export function useSpacePosts(space: Space, kind?: PostInput['kind']) {
  return useInfiniteQuery({
    queryKey: ['space-posts', space.kind, space.slug, kind ?? 'all'],
    queryFn: ({ pageParam }) => {
      const params = {
        path: { slug: space.slug },
        query: {
          limit: 20,
          ...(kind ? { kind } : {}),
          ...(pageParam ? { before: pageParam } : {}),
        },
      };
      return unwrap(
        space.kind === 'community'
          ? api.GET('/api/v1/communities/{slug}/posts', { params })
          : api.GET('/api/v1/events/{slug}/posts', { params }),
      );
    },
    initialPageParam: '',
    getNextPageParam: (last) => last.next ?? undefined,
  });
}

/** One's own posts that are not out yet. */
export function useUnpublished(status: 'draft' | 'scheduled') {
  return useQuery({
    queryKey: ['my-posts', status],
    queryFn: () =>
      unwrap(api.GET('/api/v1/me/posts', { params: { query: { status, limit: 50 } } })),
  });
}

export function useEditPost() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, change }: { id: string; change: PostChange }) =>
      unwrap(
        api.PATCH('/api/v1/posts/{post_id}', { params: { path: { post_id: id } }, body: change }),
      ),
    onSuccess: async () => {
      await Promise.all(
        [['space-posts'], ['my-posts'], ['thread']].map((queryKey) =>
          client.invalidateQueries({ queryKey }),
        ),
      );
    },
  });
}

/** Puts, changes or (with `null`) takes back one's reaction. */
export function useReact() {
  const client = useQueryClient();
  const apply = (id: string, kind: ReactionKind | null) => {
    patchPost(client, id, (post) => {
      const counts = { ...post.reactions };
      const old = post.my_reaction;
      if (old) counts[old] = (counts[old] ?? 1) - 1;
      if (kind) counts[kind] = (counts[kind] ?? 0) + 1;
      const reactions = Object.fromEntries(Object.entries(counts).filter(([, count]) => count > 0));
      return {
        ...post,
        reactions,
        my_reaction: kind,
        liked: kind !== null,
        like_count: Object.values(reactions).reduce((sum, count) => sum + count, 0),
      };
    });
  };
  return useMutation({
    mutationFn: ({ id, kind }: { id: string; kind: ReactionKind | null }) => {
      const params = { params: { path: { post_id: id } } };
      return kind
        ? unwrap(api.PUT('/api/v1/posts/{post_id}/reaction', { ...params, body: { kind } }))
        : unwrap(api.DELETE('/api/v1/posts/{post_id}/reaction', params));
    },
    meta: { free: true },
    // Quick taps reach the server in the order they were made.
    scope: { id: 'post-reaction' },
    onMutate: ({ id, kind }) => {
      apply(id, kind);
    },
    // The server has the truth about what was there before.
    onError: async () => {
      await Promise.all(
        [['space-posts'], ['thread']].map((queryKey) => client.invalidateQueries({ queryKey })),
      );
    },
  });
}

export function usePinPost() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, pin }: { id: string; pin: boolean }) => {
      const params = { params: { path: { post_id: id } } };
      return pin
        ? unwrap(api.PUT('/api/v1/posts/{post_id}/pin', params))
        : unwrap(api.DELETE('/api/v1/posts/{post_id}/pin', params));
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ['space-posts'] }),
  });
}

export function useUploadMedia() {
  return useMutation({
    mutationFn: (file: File) =>
      unwrap(
        api.POST('/api/v1/media', {
          // The body is the file itself, not JSON.
          body: file as unknown as string,
          bodySerializer: (body) => body,
          headers: { 'Content-Type': file.type },
        }),
      ),
  });
}

export function useDeleteMedia() {
  return useMutation({
    mutationFn: (media_id: string) =>
      unwrap(api.DELETE('/api/v1/media/{media_id}', { params: { path: { media_id } } })),
  });
}

export function useDeletePost() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      unwrap(api.DELETE('/api/v1/posts/{post_id}', { params: { path: { post_id: id } } })),
    // Gone from the lists at once. A page about this very post stays until the server agrees.
    onMutate: (id) => {
      for (const key of LISTS)
        client.setQueriesData<InfiniteData<FeedPage>>(
          { queryKey: key },
          (data) =>
            data && {
              ...data,
              pages: data.pages.map((page) => ({
                ...page,
                items: page.items.filter((post) => post.id !== id),
              })),
            },
        );
      client.setQueriesData<Thread>(
        { queryKey: ['thread'] },
        (data) => data && { ...data, replies: data.replies.filter((post) => post.id !== id) },
      );
    },
    // Whether it is gone or refused, the server has the truth.
    onSettled: () => {
      void Promise.all([
        client.invalidateQueries({ queryKey: ['feed'] }),
        client.invalidateQueries({ queryKey: ['discussions'] }),
        client.invalidateQueries({ queryKey: ['work-discussion'] }),
        client.invalidateQueries({ queryKey: ['space-posts'] }),
        client.invalidateQueries({ queryKey: ['my-posts'] }),
        client.invalidateQueries({ queryKey: ['author-posts'] }),
        client.invalidateQueries({ queryKey: ['thread'] }),
        client.invalidateQueries({ queryKey: ['author'] }),
        client.invalidateQueries({ queryKey: ['author-works'] }),
        client.invalidateQueries({ queryKey: ['author-reposts'] }),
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
  return {
    notifications: query.data?.notifications ?? 0,
    messages: query.data?.messages ?? 0,
    requests: query.data?.requests ?? 0,
    complaints: query.data?.complaints ?? 0,
    suggestions: query.data?.suggestions ?? 0,
  };
}

const NOTES_PAGE = 30;

/** Newest first, already gathered by the server: one entry per matter, new and read apart. */
export function useNotifications(unread = false) {
  return useInfiniteQuery({
    queryKey: ['notifications', unread],
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET('/api/v1/notifications', {
          params: {
            query: {
              limit: NOTES_PAGE,
              ...(unread ? { unread } : {}),
              ...(pageParam ? { before: pageParam } : {}),
            },
          },
        }),
      ),
    initialPageParam: '',
    getNextPageParam: (last) =>
      last.length < NOTES_PAGE ? undefined : last[last.length - 1]?.created_at,
    refetchInterval: 60_000,
  });
}

/** Marks entries (and all gathered with them) as read, or everything when no ids are given. */
export function useReadNotifications() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (ids?: string[]) =>
      unwrap(api.POST('/api/v1/notifications/read', { body: ids ? { ids } : {} })),
    meta: { free: true },
    onMutate: (ids) => {
      client.setQueriesData<InfiniteData<Notification[]>>(
        { queryKey: ['notifications'] },
        (data) =>
          data
            ? {
                ...data,
                pages: data.pages.map((page) =>
                  page.map((note) =>
                    !ids || ids.includes(note.id) ? { ...note, read: true } : note,
                  ),
                ),
              }
            : data,
      );
    },
    onSettled: () =>
      Promise.all(
        [['counts'], ['notifications']].map((queryKey) => client.invalidateQueries({ queryKey })),
      ),
  });
}

export type NotificationPreference = components['schemas']['NotificationPreferenceOut'];

const PREFERENCES = ['notification-preferences'];

export function useNotificationPreferences() {
  return useQuery({
    queryKey: PREFERENCES,
    queryFn: () => unwrap(api.GET('/api/v1/me/notification-preferences')),
  });
}

/** Changes the named categories; the rest stay as they were. */
export function useSetNotificationPreference() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (preference: NotificationPreference) =>
      unwrap(
        api.PUT('/api/v1/me/notification-preferences', { body: { preferences: [preference] } }),
      ),
    onSuccess: (data) => {
      client.setQueryData(PREFERENCES, data);
    },
  });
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
    // What is new since the last visit is told by a fresh answer, not by what was kept.
    refetchOnMount: 'always',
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

/** Writing in a conversation, and what is on its way there. */
export function useSendMessage(id: string) {
  const at = { params: { path: { conversation_id: id } } };
  return useSending<ChatMessage, Written>(
    ['messages', id],
    async ({ body, quote, file, seconds }) => {
      const uploaded = file
        ? await unwrap(
            api.POST('/api/v1/conversations/{conversation_id}/attachments', {
              ...at,
              // The body is the file itself, not JSON.
              body: file as unknown as string,
              bodySerializer: (raw) => raw,
              headers: { 'Content-Type': file.type },
            }),
          )
        : null;
      return unwrap(
        api.POST('/api/v1/conversations/{conversation_id}/messages', {
          ...at,
          body: {
            body,
            ...(quote ? { reply_to: quote.id } : {}),
            ...(uploaded ? { attachment_id: uploaded.id } : {}),
            ...(seconds ? { seconds } : {}),
          },
        }),
      );
    },
    [['conversations']],
  );
}

export function useConversationChanges(id: string) {
  const at = (message: string) => ({
    params: { path: { conversation_id: id, message_id: message } },
  });
  return useMessageChanges(
    ['messages', id],
    {
      edit: (message, body) =>
        unwrap(
          api.PATCH('/api/v1/conversations/{conversation_id}/messages/{message_id}', {
            ...at(message),
            body: { body },
          }),
        ),
      react: (message, kind) =>
        unwrap(
          api.PUT('/api/v1/conversations/{conversation_id}/messages/{message_id}/reaction', {
            ...at(message),
            body: { kind },
          }),
        ),
      remove: (message) =>
        unwrap(
          api.DELETE('/api/v1/conversations/{conversation_id}/messages/{message_id}', at(message)),
        ),
    },
    [['conversations']],
  );
}

/** Takes the conversation away from this person only; the other one keeps it. */
export function useDeleteConversation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      unwrap(
        api.DELETE('/api/v1/conversations/{conversation_id}', {
          params: { path: { conversation_id: id } },
        }),
      ),
    onSuccess: (_, id) => {
      client.setQueryData<Conversation[]>(['conversations'], (data) =>
        data?.filter((chat) => chat.id !== id),
      );
      client.removeQueries({ queryKey: ['messages', id] });
      void client.invalidateQueries({ queryKey: ['conversations'] });
      void client.invalidateQueries({ queryKey: ['counts'] });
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
    meta: { free: true },
    onMutate: (id) => {
      client.setQueryData<Conversation[]>(['conversations'], (data) =>
        data?.map((chat) => (chat.id === id ? { ...chat, unread: 0 } : chat)),
      );
    },
    onSettled: (_done, _error, id) =>
      Promise.all([
        client.invalidateQueries({ queryKey: ['counts'] }),
        client.invalidateQueries({ queryKey: ['conversation', id] }),
      ]),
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
