import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';

import type { ReactionKind } from '@/features/inbox/reactions';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';

/*
 * The common chat: one room for everyone, split into a few themed channels. Messages live on the server;
 * only the time each channel was last opened is kept on this device.
 */

export type ChannelId = 'general' | 'reading' | 'writing' | 'offtop';

export interface Channel {
  id: ChannelId;
  name: string;
  about: string;
}

export const CHANNELS: [Channel, ...Channel[]] = [
  {
    id: 'general',
    name: 'Загальний',
    about: 'Вітаємось і говоримо про все літературне',
  },
  { id: 'reading', name: 'Що читаю', about: 'Враження, поради, списки на вечір' },
  { id: 'writing', name: 'Пишу', about: 'Чернетки, блоки, майстерня й підтримка' },
  { id: 'offtop', name: 'Офтоп', about: 'Котики, кава й усе інше' },
];

export type Message = components['schemas']['ChatroomMessageOut'];

const KEY = ['chatroom'];

/* ---- When each channel was last opened, for the unread numbers ---- */

type Seen = Partial<Record<ChannelId, number>>;

const SEEN = 'escapism.chat.seen';

function load(): Seen {
  try {
    return JSON.parse(localStorage.getItem(SEEN) ?? '{}') as Seen;
  } catch {
    return {};
  }
}

let seen: Seen = typeof localStorage === 'undefined' ? {} : load();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function markSeen(channel: ChannelId) {
  seen = { ...seen, [channel]: Date.now() };
  localStorage.setItem(SEEN, JSON.stringify(seen));
  listeners.forEach((listener) => {
    listener();
  });
}

/* ---- Messages ---- */

/** Everything the chat page and the home widget need to read. */
export function useChat() {
  const opened = useSyncExternalStore(
    subscribe,
    () => seen,
    () => seen,
  );
  const query = useQuery({
    queryKey: KEY,
    queryFn: () => unwrap(api.GET('/api/v1/chat/messages')),
    refetchInterval: 5_000,
  });
  const all = query.data ?? [];
  const inChannel = (channel: ChannelId) => all.filter((message) => message.channel === channel);
  /** A channel never opened shows no number: its whole history is not news. */
  const unread = (channel: ChannelId) => {
    const since = opened[channel];
    if (since === undefined) return 0;
    return inChannel(channel).filter(
      (message) => !message.mine && Date.parse(message.created_at) > since,
    ).length;
  };
  return { inChannel, unread, loading: query.isPending, failed: query.isError };
}

export function useChatActions() {
  const client = useQueryClient();
  const refresh = () => client.invalidateQueries({ queryKey: KEY });

  const send = useMutation({
    mutationFn: ({
      channel,
      body,
      replyTo,
    }: {
      channel: ChannelId;
      body: string;
      replyTo?: string | undefined;
    }) =>
      unwrap(
        api.POST('/api/v1/chat/channels/{channel}/messages', {
          params: { path: { channel } },
          body: { body, ...(replyTo ? { reply_to: replyTo } : {}) },
        }),
      ),
    onSuccess: refresh,
  });
  const edit = useMutation({
    mutationFn: ({ id, body }: { id: string; body: string }) =>
      unwrap(
        api.PATCH('/api/v1/chat/messages/{message_id}', {
          params: { path: { message_id: id } },
          body: { body },
        }),
      ),
    onSuccess: refresh,
  });
  const react = useMutation({
    mutationFn: ({ id, kind }: { id: string; kind: ReactionKind | null }) =>
      unwrap(
        api.PUT('/api/v1/chat/messages/{message_id}/reaction', {
          params: { path: { message_id: id } },
          body: { kind },
        }),
      ),
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: (id: string) =>
      unwrap(
        api.DELETE('/api/v1/chat/messages/{message_id}', { params: { path: { message_id: id } } }),
      ),
    onSuccess: refresh,
  });

  return {
    send,
    edit,
    react,
    remove,
    failed: send.isError || edit.isError || react.isError || remove.isError,
  };
}

export function clock(at: number): string {
  return new Intl.DateTimeFormat('uk-UA', { hour: '2-digit', minute: '2-digit' }).format(at);
}

export function dayLabel(at: number): string {
  const day = new Date(at).toDateString();
  if (day === new Date().toDateString()) return 'Сьогодні';
  if (day === new Date(Date.now() - 86_400_000).toDateString()) return 'Вчора';
  return new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'long' }).format(at);
}
