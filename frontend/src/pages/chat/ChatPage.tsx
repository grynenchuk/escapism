import './chat.css';

import { ArrowDown, Pin, PinOff } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';

import { UserBadge } from '@/features/economy/Cosmetics';
import {
  CHANNELS,
  type ChannelId,
  clock,
  dayLabel,
  type Message,
  useChat,
  useChatActions,
  useChatPins,
  useMarkRead,
  usePinInChat,
  useReads,
} from '@/features/chat/chat';
import { ChatComposer } from '@/features/inbox/ChatComposer';
import { HiddenNote } from '@/features/inbox/HiddenNote';
import { useHiding } from '@/features/inbox/hidden';
import { MessageItem } from '@/features/inbox/MessageItem';
import { quoteOf } from '@/features/inbox/messages';
import { PinsButton } from '@/features/inbox/Pins';
import { isOutgoing } from '@/shared/api/outgoing';
import { ErrorState } from '@/shared/components/ErrorState';
import { Skeleton } from '@/shared/components/Loader';
import { UnreadLine } from '@/features/inbox/UnreadLine';
import { useChatScroll } from '@/features/inbox/useChatScroll';
import { useUnread } from '@/features/inbox/useUnread';
import type { RichFieldElement } from '@/shared/components/RichField';

/*
 * The common chat: everyone in one room, with a few themed channels. Messages from the same person in a
 * row are grouped, days are separated. The messages are the same ones as in every other chat.
 */

const sentAt = (message: Message) => Date.parse(message.created_at);

/** Whether a message goes on what stands before it: the same day, or the same person a moment later. */
function follows(before: Message | undefined, message: Message, what: 'day' | 'group'): boolean {
  if (!before || dayLabel(sentAt(before)) !== dayLabel(sentAt(message))) return false;
  if (what === 'day') return true;
  return (
    before.author.slug === message.author.slug && sentAt(message) - sentAt(before) < 5 * 60_000
  );
}

export function ChatPage() {
  const chat = useChat();
  const actions = useChatActions();
  const pins = useChatPins().data ?? [];
  const pin = usePinInChat();
  const [params] = useSearchParams();
  const { key } = useLocation();
  // A notification names the channel its message is in.
  const asked = CHANNELS.find((item) => item.id === params.get('channel'))?.id;
  const [channel, setChannel] = useState<ChannelId>(asked ?? 'general');
  const [reply, setReply] = useState<Message | null>(null);
  const [editing, setEditing] = useState<Message | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const input = useRef<RichFieldElement>(null);
  const messages = chat.inChannel(channel);
  const hiding = useHiding();
  // Where the reading stopped before this visit to the channel: the line above what is new.
  const reads = useReads().data;
  const markRead = useMarkRead();
  const [since, setSince] = useState<string | null>();
  if (since === undefined && reads) setSince(reads[channel] ?? null);
  const unread = useUnread(channel, messages, since, chat.fresh);
  const firstNew = unread.first;
  const current = CHANNELS.find((item) => item.id === channel) ?? CHANNELS[0];

  const lastId = messages.at(-1)?.id;
  const lastKnown = messages.findLast((message) => !isOutgoing(message.id))?.id;
  const scroll = useChatScroll(
    list,
    lastId,
    messages.at(-1)?.mine ?? false,
    firstNew,
    unread.settled,
  );
  const enter = (id: ChannelId) => {
    if (id !== channel) setSince(reads?.[id] ?? null);
    setChannel(id);
    setReply(null);
    setEditing(null);
  };
  const [visit, setVisit] = useState(key);
  if (visit !== key) {
    setVisit(key);
    if (asked) enter(asked);
  }

  const { newest } = chat;
  // Not before it is known what was new: the mark would wipe it.
  const { settled } = unread;
  useEffect(() => {
    if (settled && newest) markRead(channel, newest);
  }, [channel, settled, newest, markRead]);

  const startEditing = (message: Message | undefined) => {
    if (!message) return;
    setReply(null);
    setEditing(message);
  };
  /** What is gone is neither answered nor edited any more. */
  const forget = (id: string) => {
    if (editing?.id === id) setEditing(null);
    if (reply?.id === id) setReply(null);
  };
  const answer = (message: Message) => {
    setEditing(null);
    setReply(message);
    input.current?.focus();
  };

  return (
    <div className="chat">
      <aside className="chat-side" aria-label="Канали">
        <header className="chat-side-head">
          <h1>Загальний чат</h1>
        </header>
        <nav className="chat-channels" aria-label="Канали чату">
          {CHANNELS.map((item, number) => {
            const waiting = item.id === channel ? 0 : chat.unread(item.id);
            return (
              <button
                key={item.id}
                type="button"
                aria-current={item.id === channel ? 'true' : undefined}
                className={item.id === channel ? 'is-on' : ''}
                onClick={() => {
                  enter(item.id);
                  scroll.again();
                }}
              >
                <span className="chat-channel-no" aria-hidden="true">
                  № {number + 1}
                </span>
                <span>{item.name}</span>
                {waiting ? (
                  <span className="chat-badge" aria-label={`Непрочитаних: ${String(waiting)}`}>
                    {waiting > 99 ? '99+' : waiting}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>
      </aside>

      <section className="chat-room" aria-labelledby="chat-room-title">
        <header className="chat-room-head">
          <div>
            <h2 id="chat-room-title">{current.name}</h2>
            <p>{current.about}</p>
          </div>
          <PinsButton
            key={channel}
            chat={`chat.${channel}`}
            pins={pins.filter((item) => item.channel === channel)}
            thread={list}
            onUnpin={(id) => {
              pin.mutate({ id, pinned: false });
            }}
            error={pin.error?.message}
          />
        </header>

        <ol
          ref={list}
          className="chat-list"
          onScroll={scroll.onScroll}
          data-thread
          aria-live="polite"
        >
          {messages.map((message, at) => {
            const mine = message.mine;
            const day = dayLabel(sentAt(message));
            const newDay = !follows(messages[at - 1], message, 'day');
            const first = !follows(messages[at - 1], message, 'group') || message.id === firstNew;
            const next = messages[at + 1];
            const last = !next || !follows(message, next, 'group') || next.id === firstNew;
            return (
              <li key={message.id} className={`chat-item ${first ? 'is-first' : ''}`}>
                {newDay ? <p className="msg-day">{day}</p> : null}
                {message.id === firstNew ? <UnreadLine total={unread.ids.length} /> : null}
                <div className={`msg-group ${mine ? 'is-mine' : ''}`}>
                  {first && !mine ? (
                    <Link
                      to={`/authors/${message.author.slug}`}
                      className="chat-author"
                      title="Перейти на сторінку"
                    >
                      {message.author.alias}
                      <UserBadge appearance={message.author.appearance} />
                      {message.moderator ? <span className="chat-role">модератор</span> : null}
                    </Link>
                  ) : null}
                  <MessageItem
                    message={message}
                    outgoing={chat.onItsWay(message.id)}
                    canDelete={message.can_delete}
                    fresh={unread.ids.includes(message.id)}
                    tabbable={message.id === lastKnown}
                    extras={
                      message.can_pin
                        ? [
                            {
                              label: message.pinned ? 'Відкріпити' : 'Закріпити',
                              icon: message.pinned ? PinOff : Pin,
                              onSelect: () => {
                                pin.mutate({ id: message.id, pinned: !message.pinned });
                              },
                            },
                          ]
                        : undefined
                    }
                    actions={{
                      edit: (body, done) => {
                        actions.edit.mutate({ id: message.id, body }, { onSuccess: done });
                      },
                      react: (kind) => {
                        actions.react.mutate({ id: message.id, kind });
                      },
                      remove: () => {
                        actions.remove.mutate(message.id);
                        forget(message.id);
                      },
                      busy: actions.edit.isPending || actions.remove.isPending,
                    }}
                    onReply={() => {
                      answer(message);
                    }}
                    onEdit={() => {
                      startEditing(message);
                    }}
                    onHide={() => {
                      hiding.hide(message.id);
                      forget(message.id);
                    }}
                  />
                  {last ? (
                    <time dateTime={message.created_at}>{clock(sentAt(message))}</time>
                  ) : null}
                </div>
              </li>
            );
          })}
          {chat.loading ? (
            <li>
              <Skeleton variant="chat" count={5} label="Завантажуємо повідомлення…" />
            </li>
          ) : messages.length ? null : chat.failed ? (
            <li>
              <ErrorState
                compact
                title="Повідомлення не завантажились"
                onRetry={() => void chat.retry()}
              />
            </li>
          ) : (
            <li className="chat-empty">Тут ще тихо. Напиши перше повідомлення.</li>
          )}
        </ol>
        {scroll.away ? (
          <div className="msg-down">
            <button type="button" aria-label="До останніх повідомлень" onClick={scroll.toFoot}>
              <ArrowDown aria-hidden="true" size={20} />
            </button>
          </div>
        ) : null}

        {actions.failed || pin.isError ? (
          <p className="chat-empty" role="alert">
            {pin.error?.message ?? 'Не вдалося виконати дію. Спробуй ще раз.'}
          </p>
        ) : null}

        <HiddenNote onUndo={hiding.undo} />

        <ChatComposer
          key={channel}
          field={input}
          placeholder={`Написати в #${current.name}…`}
          answering={reply?.body}
          onStopAnswering={() => {
            setReply(null);
          }}
          editing={editing ? { id: editing.id, body: editing.body } : null}
          onStopEditing={() => {
            setEditing(null);
          }}
          onSave={(body, done) => {
            if (editing) actions.edit.mutate({ id: editing.id, body }, { onSuccess: done });
          }}
          onEditLast={() => {
            startEditing(messages.findLast((message) => message.mine && !isOutgoing(message.id)));
          }}
          busy={actions.edit.isPending}
          onSend={(body, done) => {
            chat.send({ channel, body, quote: reply ? quoteOf(reply) : undefined });
            setReply(null);
            done();
          }}
        />
      </section>
    </div>
  );
}
