import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { useHidden, withoutHidden } from '@/features/inbox/hidden';
import { useMe } from '@/features/auth/session';
import { drawn, useMessageChanges, useSending, type Written } from '@/features/inbox/messages';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';

/*
 * The common chat: one room for everyone, split into a few themed channels. Until when each channel is
 * read is kept on the server, so that what is read on a phone is read on a computer as well.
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
/** Of a message still on its way: nothing can be done to it yet. */
const PLAIN = { can_delete: false, moderator: false, pinned: false, can_pin: false };

/* ---- Until when each channel is read, for the unread numbers ---- */

/** Until when each channel is read, by the server's clock; empty before the first visit to the chat. */
export type Reads = Partial<Record<ChannelId, string>>;

const READS = ['chatroom-reads'];

export const useReads = () => {
  const me = useMe().data;
  return useQuery({
    queryKey: READS,
    queryFn: async (): Promise<Reads> => unwrap(api.GET('/api/v1/chat/reads')),
    enabled: Boolean(me),
    refetchInterval: 60_000,
  });
};

/** Marks a channel as read up to a message: here at once, and on the person's other devices after. */
export function useMarkRead() {
  const client = useQueryClient();
  return useCallback(
    (channel: ChannelId, until: string) => {
      const known = client.getQueryData<Reads>(READS);
      const before = known?.[channel];
      if (before && Date.parse(before) >= Date.parse(until)) return;
      // An answer already on its way does not know of this yet.
      void client.cancelQueries({ queryKey: READS });
      // On the first visit the other channels begin here too: their whole past is not news.
      const first = Object.fromEntries(CHANNELS.map(({ id }) => [id, until]));
      client.setQueryData<Reads>(READS, { ...first, ...known, [channel]: until });
      unwrap(
        api.POST('/api/v1/chat/channels/{channel}/read', {
          params: { path: { channel } },
          body: { until },
        }),
      ).catch(() => {
        // Not saved: ask what the server holds, so that the number tells the truth.
        void client.invalidateQueries({ queryKey: READS });
      });
    },
    [client],
  );
}

/* ---- Messages ---- */

/** A channel's messages of others since it was last read; none before the first visit to the chat. */
const newIn = (all: Message[], channel: ChannelId, since: string | undefined) =>
  since === undefined
    ? 0
    : all.filter(
        (message) =>
          message.channel === channel &&
          !message.mine &&
          Date.parse(message.created_at) > Date.parse(since),
      ).length;

/**
 * What has come to any channel since the last visit to the chat, for the menu of the site. Opening the
 * chat clears it; the channels not looked into keep their own numbers there. Asks far less often than
 * the chat itself.
 */
export function useChatUnread(): number {
  const reads = Object.values(useReads().data ?? {});
  const visited = reads.length ? Math.max(...reads.map((at) => Date.parse(at))) : undefined;
  const gone = useHidden();
  const query = useQuery({
    queryKey: KEY,
    queryFn: () => unwrap(api.GET('/api/v1/chat/messages')),
    // Whoever has never opened the chat has nothing to count.
    enabled: visited !== undefined,
    refetchInterval: 60_000,
    select: (all) =>
      visited === undefined
        ? 0
        : withoutHidden(all, gone).filter(
            (message) => !message.mine && Date.parse(message.created_at) > visited,
          ).length,
  });
  return query.data ?? 0;
}

/** Everything the chat page and the home widget need to read. */
export function useChat() {
  const opened = useReads().data ?? {};
  const query = useQuery({
    queryKey: KEY,
    queryFn: () => unwrap(api.GET('/api/v1/chat/messages')),
    // What is new since the last visit is told by a fresh answer, not by what was kept.
    refetchOnMount: 'always',
    refetchInterval: 5_000,
  });
  const gone = useHidden();
  const all = withoutHidden(query.data ?? [], gone);
  const me = useMe().data;
  const { send, outgoing } = useSendToChat();
  /** The messages of a channel, one's own that are still on their way last. */
  const inChannel = (channel: ChannelId): Message[] => [
    ...all.filter((message) => message.channel === channel),
    ...outgoing.flatMap((item) =>
      me && item.variables.channel === channel
        ? [{ ...drawn(item), channel, author: me, ...PLAIN }]
        : [],
    ),
  ];
  /** Before the first visit to the chat there are no numbers: its whole history is not news. */
  const unread = (channel: ChannelId) => newIn(all, channel, opened[channel]);
  return {
    /** The time of the newest message in the whole chat, seen by whoever has the chat open. */
    newest: query.data?.reduce<string | undefined>(
      (last, { created_at: at }) => (last && Date.parse(last) >= Date.parse(at) ? last : at),
      undefined,
    ),
    inChannel,
    unread,
    send,
    onItsWay: (id: string) => outgoing.find((item) => item.id === id),
    loading: query.isPending,
    /** The messages are what the server holds now, not what was kept from before. */
    fresh: query.isFetchedAfterMount,
    failed: query.isError,
    retry: query.refetch,
  };
}

const useSendToChat = () =>
  useSending<Message, Written & { channel: ChannelId }>(KEY, ({ channel, body, quote }) =>
    unwrap(
      api.POST('/api/v1/chat/channels/{channel}/messages', {
        params: { path: { channel } },
        body: { body, ...(quote ? { reply_to: quote.id } : {}) },
      }),
    ),
  );

export function useChatActions() {
  const at = (id: string) => ({ params: { path: { message_id: id } } });
  return useMessageChanges(KEY, {
    edit: (id, body) =>
      unwrap(api.PATCH('/api/v1/chat/messages/{message_id}', { ...at(id), body: { body } })),
    react: (id, kind) =>
      unwrap(api.PUT('/api/v1/chat/messages/{message_id}/reaction', { ...at(id), body: { kind } })),
    remove: (id) => unwrap(api.DELETE('/api/v1/chat/messages/{message_id}', at(id))),
  });
}

const PINS = ['chatroom-pins'];

/** What the moderators keep in sight in every channel. */
export const useChatPins = () =>
  useQuery({
    queryKey: PINS,
    queryFn: () => unwrap(api.GET('/api/v1/chat/pins')),
    refetchInterval: 30_000,
  });

export function usePinInChat() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, pinned }: { id: string; pinned: boolean }) => {
      const at = { params: { path: { message_id: id } } };
      return pinned
        ? unwrap(api.PUT('/api/v1/chat/messages/{message_id}/pin', at))
        : unwrap(api.DELETE('/api/v1/chat/messages/{message_id}/pin', at));
    },
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: PINS }),
        client.invalidateQueries({ queryKey: KEY }),
      ]),
  });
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
