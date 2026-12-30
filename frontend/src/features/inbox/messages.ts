import { type QueryKey, useMutation, useQueryClient } from '@tanstack/react-query';

import type { components } from '@/shared/api/schema';
import { KEEP_UNSENT, type Outgoing, useOutgoing } from '@/shared/api/outgoing';

import type { ReactionKind } from './reactions';

type Kept = components['schemas']['MessageOut'];
type Quote = components['schemas']['QuoteOut'];

/** What a person has written, with all that is needed to show it before the server answers. */
export interface Written {
  body: string;
  quote?: Quote | undefined;
  /** A picture or a voice recording, and the address the picture can be shown at meanwhile. */
  file?: File;
  preview?: string;
  seconds?: number | undefined;
}

/** A message as others will see it, made on this device. */
export const drawn = ({ id, at, variables }: Outgoing<Written>): Kept => ({
  id,
  body: variables.body,
  created_at: at,
  mine: true,
  edited: false,
  read: false,
  reply_to: variables.quote ?? null,
  reactions: [],
  attachment: variables.file
    ? {
        kind: variables.seconds ? 'audio' : 'image',
        // A recording has no address until it is uploaded; nothing is asked of this one.
        url: variables.preview ?? 'about:blank',
        seconds: variables.seconds ?? null,
      }
    : null,
});

export const quoteOf = (
  message: { id: string; body: string; mine: boolean; author?: { alias: string } },
  body = message.body,
): Quote => ({ id: message.id, body, mine: message.mine, author: message.author?.alias ?? '' });

/** One's reaction put, changed or taken back, with the numbers beside it. */
export function reacted<M extends Pick<Kept, 'reactions'>>(
  message: M,
  kind: ReactionKind | null,
): M {
  const others = (message.reactions ?? [])
    .map((item) => (item.mine ? { ...item, mine: false, count: item.count - 1 } : item))
    .filter((item) => item.count > 0);
  if (!kind) return { ...message, reactions: others };
  const there = others.some((item) => item.kind === kind);
  return {
    ...message,
    reactions: there
      ? others.map((item) =>
          item.kind === kind ? { ...item, mine: true, count: item.count + 1 } : item,
        )
      : [...others, { kind, count: 1, mine: true }],
  };
}

/**
 * Sending to one thread: the words are shown at once (`outgoing`) and take their place in the list kept
 * under `queryKey` when the server accepts them. They go one by one, in the order they were written.
 */
export function useSending<M extends { id: string }, V extends Written>(
  queryKey: QueryKey,
  post: (written: V) => Promise<M>,
  also: QueryKey[] = [],
) {
  const client = useQueryClient();
  const mutationKey = ['send', ...queryKey];
  const send = useMutation({
    mutationKey,
    gcTime: KEEP_UNSENT,
    scope: { id: mutationKey.join(':') },
    mutationFn: post,
    onSuccess: (made) => {
      client.setQueryData<M[]>(queryKey, (list) =>
        list && !list.some((item) => item.id === made.id) ? [...list, made] : list,
      );
      // A list that was asked for before this message would come without it.
      for (const key of [queryKey, ...also]) void client.invalidateQueries({ queryKey: key });
    },
  });
  return { send: send.mutate, outgoing: useOutgoing<V>(mutationKey) };
}

/** Changing, reacting to and removing messages of one thread: shown at once, undone if refused. */
export function useMessageChanges(
  queryKey: QueryKey,
  ask: {
    edit: (id: string, body: string) => Promise<unknown>;
    react: (id: string, kind: ReactionKind | null) => Promise<unknown>;
    remove: (id: string) => Promise<unknown>;
  },
  also: QueryKey[] = [],
) {
  const client = useQueryClient();
  const mutationKey = ['change', ...queryKey];
  const show = async (change: (list: Kept[]) => Kept[]) => {
    await client.cancelQueries({ queryKey });
    client.setQueryData<Kept[]>(queryKey, (list) => list && change(list));
  };
  const one = (id: string, change: (message: Kept) => Kept) =>
    show((list) => list.map((item) => (item.id === id ? change(item) : item)));
  const common = {
    mutationKey,
    scope: { id: mutationKey.join(':') },
    meta: { free: true },
    onSettled: () => {
      // While another change is on its way, the server's answer would undo it on the screen.
      if (client.isMutating({ mutationKey }) > 1) return;
      for (const key of [queryKey, ...also]) void client.invalidateQueries({ queryKey: key });
    },
  };
  const edit = useMutation({
    ...common,
    mutationFn: ({ id, body }: { id: string; body: string }) => ask.edit(id, body),
    onMutate: ({ id, body }) => one(id, (message) => ({ ...message, body, edited: true })),
  });
  const react = useMutation({
    ...common,
    mutationFn: ({ id, kind }: { id: string; kind: ReactionKind | null }) => ask.react(id, kind),
    onMutate: ({ id, kind }) => one(id, (message) => reacted(message, kind)),
  });
  const remove = useMutation({
    ...common,
    mutationFn: ask.remove,
    onMutate: (id) => show((list) => list.filter((item) => item.id !== id)),
  });
  return { edit, react, remove, failed: edit.isError || react.isError || remove.isError };
}
