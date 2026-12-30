import './chat.css';

import { ArrowDown } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import { UserBadge } from '@/features/economy/Cosmetics';
import {
  CHANNELS,
  type ChannelId,
  clock,
  dayLabel,
  type Message,
  useChat,
  useChatActions,
  useMarkRead,
  useReads,
} from '@/features/chat/chat';
import { ChatComposer } from '@/features/inbox/ChatComposer';
import { HiddenNote } from '@/features/inbox/HiddenNote';
import { useHiding } from '@/features/inbox/hidden';
import { MessageItem } from '@/features/inbox/MessageItem';
import { quoteOf } from '@/features/inbox/messages';
import { isOutgoing } from '@/shared/api/outgoing';
import { useChatScroll } from '@/features/inbox/useChatScroll';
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
  const [channel, setChannel] = useState<ChannelId>('general');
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
  if (since === undefined && reads) setSince(reads.general ?? null);
  const firstNew = since
    ? messages.find((message) => !message.mine && sentAt(message) > Date.parse(since))?.id
    : undefined;
  const current = CHANNELS.find((item) => item.id === channel) ?? CHANNELS[0];

  const lastId = messages.at(-1)?.id;
  const lastKnown = messages.findLast((message) => !isOutgoing(message.id))?.id;
  const scroll = useChatScroll(list, lastId, messages.at(-1)?.mine ?? false);

  const { newest } = chat;
  const known = reads !== undefined;
  useEffect(() => {
    if (known && newest) markRead(channel, newest);
  }, [channel, known, newest, markRead]);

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
            const unread = item.id === channel ? 0 : chat.unread(item.id);
            return (
              <button
                key={item.id}
                type="button"
                aria-current={item.id === channel ? 'true' : undefined}
                className={item.id === channel ? 'is-on' : ''}
                onClick={() => {
                  if (item.id !== channel) setSince(reads?.[item.id] ?? null);
                  setChannel(item.id);
                  setReply(null);
                  setEditing(null);
                  scroll.toFoot();
                }}
              >
                <span className="chat-channel-no" aria-hidden="true">
                  № {number + 1}
                </span>
                <span>{item.name}</span>
                {unread ? (
                  <span className="chat-badge" aria-label={`Непрочитаних: ${String(unread)}`}>
                    {unread > 99 ? '99+' : unread}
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
                {message.id === firstNew ? <p className="chat-new">Нові повідомлення</p> : null}
                <div className={`msg-group ${mine ? 'is-mine' : ''}`}>
                  {first && !mine ? (
                    <Link
                      to={`/authors/${message.author.slug}`}
                      className="chat-author"
                      title="Перейти на сторінку"
                    >
                      {message.author.alias}
                      <UserBadge appearance={message.author.appearance} />
                    </Link>
                  ) : null}
                  <MessageItem
                    message={message}
                    outgoing={chat.onItsWay(message.id)}
                    canDelete={message.can_delete}
                    tabbable={message.id === lastKnown}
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
          {messages.length === 0 && !chat.loading ? (
            <li className="chat-empty">
              {chat.failed
                ? 'Не вдалося завантажити чат.'
                : 'Тут ще тихо. Напиши перше повідомлення.'}
            </li>
          ) : null}
        </ol>
        {scroll.away ? (
          <div className="msg-down">
            <button type="button" aria-label="До останніх повідомлень" onClick={scroll.toFoot}>
              <ArrowDown aria-hidden="true" size={20} />
            </button>
          </div>
        ) : null}

        {actions.failed ? (
          <p className="chat-empty" role="alert">
            Не вдалося виконати дію. Спробуй ще раз.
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
