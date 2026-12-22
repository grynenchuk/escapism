import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { MessageActions } from '@/features/inbox/MessageItem';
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
    refetchInterval: 5_000,
  });
}

/** Everything that changes a chat; each one reads the lists again afterwards. */
export function useTopicActions(slug: string, topicId: string) {
  const client = useQueryClient();
  const refresh = () => {
    void client.invalidateQueries({ queryKey: ['topics', slug] });
    void client.invalidateQueries({ queryKey: ['group-chats'] });
    return client.invalidateQueries({ queryKey: ['topic-messages', topicId] });
  };
  const at = (messageId: string) => ({ slug, topic_id: topicId, message_id: messageId });

  const send = useMutation({
    mutationFn: ({ body, replyTo }: { body: string; replyTo?: string | undefined }) =>
      unwrap(
        api.POST('/api/v1/communities/{slug}/topics/{topic_id}/messages', {
          params: { path: { slug, topic_id: topicId } },
          body: { body, ...(replyTo ? { reply_to: replyTo } : {}) },
        }),
      ),
    onSuccess: refresh,
  });
  const edit = useMutation({
    mutationFn: ({ id, body }: { id: string; body: string }) =>
      unwrap(
        api.PATCH('/api/v1/communities/{slug}/topics/{topic_id}/messages/{message_id}', {
          params: { path: at(id) },
          body: { body },
        }),
      ),
    onSuccess: refresh,
  });
  const react = useMutation({
    mutationFn: ({
      id,
      kind,
    }: {
      id: string;
      kind: components['schemas']['MessageReactionKind'] | null;
    }) =>
      unwrap(
        api.PUT('/api/v1/communities/{slug}/topics/{topic_id}/messages/{message_id}/reaction', {
          params: { path: at(id) },
          body: { kind },
        }),
      ),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: (id: string) =>
      unwrap(
        api.DELETE('/api/v1/communities/{slug}/topics/{topic_id}/messages/{message_id}', {
          params: { path: at(id) },
        }),
      ),
    onSuccess: refresh,
  });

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
  return { send, forMessage, failed: edit.isError || react.isError || remove.isError };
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
  return { add, remove };
}
