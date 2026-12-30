import '@/features/communities/group-chat.css';

import { type QueryClient, useQueryClient } from '@tanstack/react-query';
import { Check, Search } from 'lucide-react';
import { type ReactNode, useState } from 'react';

import { CHANNELS, type ChannelId } from '@/features/chat/chat';
import { type Topic, useGroupChats, useTopics } from '@/features/communities/chat';
import { GroupFace } from '@/features/inbox/InboxParts';
import { Avatar } from '@/features/shell/AppShell';
import { api, unwrap } from '@/shared/api/client';
import { Loader } from '@/shared/components/Loader';

import { useConversations } from './social';

/** A place to write in: a channel of the common chat, a thread of a community, a conversation. */
export type ChatPlace =
  | { kind: 'room'; channel: ChannelId }
  | { kind: 'talk'; id: string }
  | { kind: 'group'; slug: string; topic: string };

export const pathOf = (place: ChatPlace) =>
  place.kind === 'room'
    ? `/chat?channel=${place.channel}`
    : place.kind === 'talk'
      ? `/messages/${place.id}`
      : `/messages/c/${place.slug}/${place.topic}`;

/** The lists that show what has been written there. */
export const listsOf = (place: ChatPlace) =>
  place.kind === 'room'
    ? [['chatroom']]
    : place.kind === 'talk'
      ? [['messages', place.id], ['conversations']]
      : [['topic-messages', place.topic], ['topics', place.slug], ['group-chats']];

export function writeTo(place: ChatPlace, body: string): Promise<unknown> {
  if (place.kind === 'room')
    return unwrap(
      api.POST('/api/v1/chat/channels/{channel}/messages', {
        params: { path: { channel: place.channel } },
        body: { body },
      }),
    );
  if (place.kind === 'talk')
    return unwrap(
      api.POST('/api/v1/conversations/{conversation_id}/messages', {
        params: { path: { conversation_id: place.id } },
        body: { body },
      }),
    );
  return unwrap(
    api.POST('/api/v1/communities/{slug}/topics/{topic_id}/messages', {
      params: { path: { slug: place.slug, topic_id: place.topic } },
      body: { body },
    }),
  );
}

/** At how many chats at once a post may be sent: enough for friends, too few to flood. */
const MOST = 5;
/** With fewer chats than this there is nothing to search. */
const MANY = 7;

export const keyOf = (place: ChatPlace) =>
  place.kind === 'room'
    ? `room:${place.channel}`
    : place.kind === 'talk'
      ? `talk:${place.id}`
      : `group:${place.slug}`;

/** The thread a post goes to when nobody has chosen one: the first where this person may write. */
const firstOf = (topics: Topic[]) => topics.find((topic) => topic.can_write);

/** Sends to a chat; a community without a chosen thread gets it in the first one. Tells where it went. */
export async function sendTo(client: QueryClient, place: ChatPlace, body: string) {
  let to = place;
  if (place.kind === 'group' && !place.topic) {
    const topics = await client.query({
      queryKey: ['topics', place.slug],
      queryFn: () =>
        unwrap(
          api.GET('/api/v1/communities/{slug}/topics', { params: { path: { slug: place.slug } } }),
        ),
    });
    const topic = firstOf(topics);
    if (!topic) throw new Error('У цьому чаті зараз не можна писати.');
    to = { ...place, topic: topic.id };
  }
  await writeTo(to, body);
  await Promise.all(listsOf(to).map((queryKey) => client.invalidateQueries({ queryKey })));
  return to;
}

/** Whom to send to: the channels of the common chat, then conversations and communities, the latest first. */
export function ChatPicker({
  places,
  onChange,
}: {
  places: ChatPlace[];
  onChange: (places: ChatPlace[]) => void;
}) {
  const talks = useConversations();
  const groups = useGroupChats();
  const client = useQueryClient();
  const [search, setSearch] = useState('');
  const chosen = new Set(places.map(keyOf));
  const full = places.length >= MOST;

  const toggle = (place: ChatPlace) => {
    const key = keyOf(place);
    onChange(
      chosen.has(key)
        ? places.filter((item) => keyOf(item) !== key)
        : full
          ? places
          : [...places, place],
    );
  };
  const all: { place: ChatPlace; name: string; about: string; face: ReactNode; at: string }[] = [
    ...(talks.data ?? []).map((talk) => ({
      place: { kind: 'talk' as const, id: talk.id },
      name: talk.with.alias,
      about: `@${talk.with.slug}`,
      face: <Avatar name={talk.with.alias} size="sm" appearance={talk.with.appearance} />,
      at: talk.last_message_at ?? '',
    })),
    ...(groups.data ?? []).map((group) => ({
      place: { kind: 'group' as const, slug: group.slug, topic: '' },
      name: group.name,
      about: 'Чат спільноти',
      face: <GroupFace chat={group} />,
      at: group.last_message_at ?? '',
    })),
  ].sort((one, other) => other.at.localeCompare(one.at));
  const wanted = search.trim().toLocaleLowerCase('uk');
  const shown = all.filter((item) =>
    `${item.name} ${item.about}`.toLocaleLowerCase('uk').includes(wanted),
  );

  return (
    <div className="share-chats">
      <div className="share-rooms" role="group" aria-label="Загальний чат">
        <span>Загальний чат</span>
        {CHANNELS.map((channel) => {
          const place = { kind: 'room' as const, channel: channel.id };
          const on = chosen.has(keyOf(place));
          return (
            <button
              key={channel.id}
              type="button"
              aria-pressed={on}
              disabled={full && !on}
              onClick={() => {
                toggle(place);
              }}
            >
              {channel.name}
            </button>
          );
        })}
      </div>
      {all.length >= MANY ? (
        <label className="share-search">
          <Search aria-hidden="true" size={18} />
          <input
            type="search"
            aria-label="Знайти чат"
            placeholder="Знайти розмову чи спільноту"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
            }}
          />
        </label>
      ) : null}
      {talks.isPending || groups.isPending ? (
        <Loader label="Шукаємо твої чати…" />
      ) : talks.isError || groups.isError ? (
        <p role="alert" className="share-post-error">
          Чати не завантажились.{' '}
          <button
            type="button"
            className="share-again"
            onClick={() => {
              void client.invalidateQueries({ queryKey: ['conversations'] });
              void client.invalidateQueries({ queryKey: ['group-chats'] });
            }}
          >
            Спробувати ще раз
          </button>
        </p>
      ) : shown.length ? (
        <ul>
          {shown.map(({ place, name, about, face }) => {
            const key = keyOf(place);
            const on = chosen.has(key);
            const picked = places.find((item) => keyOf(item) === key);
            return (
              <li key={key}>
                <button
                  type="button"
                  className="share-chat"
                  aria-pressed={on}
                  disabled={full && !on}
                  onClick={() => {
                    toggle(place);
                  }}
                >
                  {face}
                  <span>
                    <strong>{name}</strong>
                    <small>{about}</small>
                  </span>
                  <i aria-hidden="true">{on ? <Check size={15} /> : null}</i>
                </button>
                {picked?.kind === 'group' ? (
                  <Threads
                    slug={picked.slug}
                    topic={picked.topic}
                    onChange={(topic) => {
                      onChange(
                        places.map((item) => (item === picked ? { ...picked, topic } : item)),
                      );
                    }}
                  />
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p>{wanted ? 'Нічого не знайдено.' : 'Тут зʼявляться твої розмови й чати спільнот.'}</p>
      )}
      {full ? <p role="status">Можна обрати до {MOST} чатів за раз.</p> : null}
    </div>
  );
}

/** Which thread of the community; asked only when there is more than one to write in. */
function Threads({
  slug,
  topic,
  onChange,
}: {
  slug: string;
  topic: string;
  onChange: (topic: string) => void;
}) {
  const topics = useTopics(slug).data;
  if (!topics) return null;
  const open = topics.filter((item) => item.can_write);
  if (!open.length) return <p className="share-threads">У цьому чаті зараз не можна писати.</p>;
  if (open.length === 1) return null;
  return (
    <div className="share-threads" role="group" aria-label="Гілка чату">
      {open.map((item) => (
        <button
          key={item.id}
          type="button"
          aria-pressed={item.id === (topic || firstOf(topics)?.id)}
          onClick={() => {
            onChange(item.id);
          }}
        >
          # {item.title}
        </button>
      ))}
    </div>
  );
}
