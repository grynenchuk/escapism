import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { MessageActions } from '@/features/inbox/MessageItem';
import { useMessageChanges, useSending, type Written } from '@/features/inbox/messages';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';

export type Topic = components['schemas']['TopicOut'];
export type ChatPost = components['schemas']['ChatMessageOut'];
export type GroupChat = components['schemas']['GroupChatOut'];

/** The chats of every community the person belongs to, with what is unread in each. */
export function useGroupChats() {
  return useQuery({
    queryKey: ['group-chats'],
    queryFn: () => unwrap(api.GET('/api/v1/me/group-chats')),
    refetchInterval: 20_000,
  });
}

/** Marks a thread as read, and brings the numbers on the lists and the badge up to date. */
export function useReadTopic(slug: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (topicId: string) =>
      unwrap(
        api.POST('/api/v1/communities/{slug}/topics/{topic_id}/read', {
          params: { path: { slug, topic_id: topicId } },
        }),
      ),
    meta: { free: true },
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: ['group-chats'] }),
        client.invalidateQueries({ queryKey: ['topics', slug] }),
        client.invalidateQueries({ queryKey: ['counts'] }),
      ]),
  });
}

export function useTopics(slug: string) {
  return useQuery({
    queryKey: ['topics', slug],
    queryFn: () =>
      unwrap(api.GET('/api/v1/communities/{slug}/topics', { params: { path: { slug } } })),
    refetchInterval: 15_000,
  });
}

export function useTopicMessages(slug: string, topicId: string) {
  return useQuery({
    queryKey: ['topic-messages', topicId],
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/communities/{slug}/topics/{topic_id}/messages', {
          params: { path: { slug, topic_id: topicId } },
        }),
      ),
    enabled: Boolean(topicId),
    // What is new since the last visit is told by a fresh answer, not by what was kept.
    refetchOnMount: 'always',
    refetchInterval: 5_000,
  });
}

/** What the staff keep in sight above a thread. */
export function useTopicPins(slug: string, topicId: string) {
  return useQuery({
    queryKey: ['topic-pins', topicId],
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/communities/{slug}/topics/{topic_id}/pins', {
          params: { path: { slug, topic_id: topicId } },
        }),
      ),
    refetchInterval: 30_000,
  });
}

/** What the staff do to keep order in a thread: pinning, and asking someone to keep silent for a while. */
export function useTopicOrder(slug: string, topicId: string) {
  const client = useQueryClient();
  const onSuccess = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: ['topic-pins', topicId] }),
      client.invalidateQueries({ queryKey: ['topic-messages', topicId] }),
    ]);
  const pin = useMutation({
    mutationFn: ({ id, pinned }: { id: string; pinned: boolean }) => {
      const at = { params: { path: { slug, topic_id: topicId, message_id: id } } };
      return pinned
        ? unwrap(
            api.PUT('/api/v1/communities/{slug}/topics/{topic_id}/messages/{message_id}/pin', at),
          )
        : unwrap(
            api.DELETE(
              '/api/v1/communities/{slug}/topics/{topic_id}/messages/{message_id}/pin',
              at,
            ),
          );
    },
    onSuccess,
  });
  const mute = useMutation({
    mutationFn: ({ who, hours }: { who: string; hours: 1 | 24 | 168 | null }) => {
      const at = { params: { path: { slug, user_slug: who } } };
      return hours
        ? unwrap(
            api.PUT('/api/v1/communities/{slug}/mutes/{user_slug}', { ...at, body: { hours } }),
          )
        : unwrap(api.DELETE('/api/v1/communities/{slug}/mutes/{user_slug}', at));
    },
    onSuccess,
  });
  return { pin, mute, error: pin.error ?? mute.error };
}

/** Everything that changes a chat: shown at once, then read again with the lists. */
export function useTopicActions(slug: string, topicId: string) {
  const queryKey = ['topic-messages', topicId];
  const lists = [['topics', slug], ['group-chats']];
  const at = (messageId: string) => ({
    params: { path: { slug, topic_id: topicId, message_id: messageId } },
  });
  const { send, outgoing } = useSending<ChatPost, Written>(
    queryKey,
    ({ body, quote }) =>
      unwrap(
        api.POST('/api/v1/communities/{slug}/topics/{topic_id}/messages', {
          params: { path: { slug, topic_id: topicId } },
          body: { body, ...(quote ? { reply_to: quote.id } : {}) },
        }),
      ),
    lists,
  );
  const { edit, react, remove, failed } = useMessageChanges(
    queryKey,
    {
      edit: (id, body) =>
        unwrap(
          api.PATCH('/api/v1/communities/{slug}/topics/{topic_id}/messages/{message_id}', {
            ...at(id),
            body: { body },
          }),
        ),
      react: (id, kind) =>
        unwrap(
          api.PUT('/api/v1/communities/{slug}/topics/{topic_id}/messages/{message_id}/reaction', {
            ...at(id),
            body: { kind },
          }),
        ),
      remove: (id) =>
        unwrap(
          api.DELETE('/api/v1/communities/{slug}/topics/{topic_id}/messages/{message_id}', at(id)),
        ),
    },
    lists,
  );

  const forMessage = (id: string): MessageActions => ({
    edit: (body, done) => {
      edit.mutate({ id, body }, { onSuccess: done });
    },
    react: (kind) => {
      react.mutate({ id, kind });
    },
    remove: () => {
      remove.mutate(id);
    },
    busy: edit.isPending || remove.isPending,
  });
  return { send, outgoing, forMessage, failed };
}

export function useTopicManage(slug: string) {
  const client = useQueryClient();
  const refresh = () => {
    void client.invalidateQueries({ queryKey: ['group-chats'] });
    return client.invalidateQueries({ queryKey: ['topics', slug] });
  };
  const add = useMutation({
    mutationFn: (title: string) =>
      unwrap(
        api.POST('/api/v1/communities/{slug}/topics', {
          params: { path: { slug } },
          body: { title },
        }),
      ),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: (topicId: string) =>
      unwrap(
        api.DELETE('/api/v1/communities/{slug}/topics/{topic_id}', {
          params: { path: { slug, topic_id: topicId } },
        }),
      ),
    onSuccess: refresh,
  });
  const update = useMutation({
    mutationFn: ({ id, ...body }: { id: string; staff_only?: boolean; title?: string }) =>
      unwrap(
        api.PATCH('/api/v1/communities/{slug}/topics/{topic_id}', {
          params: { path: { slug, topic_id: id } },
          body,
        }),
      ),
    onSuccess: refresh,
  });
  return { add, remove, update };
}
