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
  markSeen,
  type Message,
  useChat,
  useChatActions,
} from '@/features/chat/chat';
import { ChatComposer } from '@/features/inbox/ChatComposer';
import { MessageShell } from '@/features/inbox/MessageShell';
import { type ReactionKind, REACTIONS } from '@/features/inbox/reactions';
import { jumpTo, useChatScroll } from '@/features/inbox/useChatScroll';
import type { RichFieldElement } from '@/shared/components/RichField';
import { RichText } from '@/shared/components/RichText';
import { plain } from '@/shared/lib/rich';

/*
 * The common chat: everyone in one room, with a few themed channels. Messages from the same person in a
 * row are grouped, days are separated, any message can be answered or reacted to.
 */

const sentAt = (message: Message) => Date.parse(message.created_at);

export function ChatPage() {
  const chat = useChat();
  const actions = useChatActions();
  const [channel, setChannel] = useState<ChannelId>('general');
  const [reply, setReply] = useState<Message | null>(null);
  const [editing, setEditing] = useState<Message | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const input = useRef<RichFieldElement>(null);
  const messages = chat.inChannel(channel);
  const current = CHANNELS.find((item) => item.id === channel) ?? CHANNELS[0];

  const lastId = messages.at(-1)?.id;
  const scroll = useChatScroll(list, lastId, messages.at(-1)?.mine ?? false);

  useEffect(() => {
    markSeen(channel);
  }, [channel, messages.length]);

  const startEditing = (message: Message | undefined) => {
    if (!message) return;
    setReply(null);
    setEditing(message);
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
                {unread ? <span className="chat-badge">{unread}</span> : null}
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
            const prev = messages[at - 1];
            const newDay = !prev || dayLabel(sentAt(prev)) !== dayLabel(sentAt(message));
            const grouped =
              !newDay &&
              prev.author.slug === message.author.slug &&
              sentAt(message) - sentAt(prev) < 5 * 60_000 &&
              !message.reply_to;
            const mine = message.mine;
            const reactions = message.reactions ?? [];
            const chosen = reactions.filter((item) => item.mine).map((item) => item.kind);
            const quote = message.reply_to;
            /** A second press on one's own reaction takes it back. */
            const toggle = (kind: ReactionKind) => {
              actions.react.mutate({ id: message.id, kind: chosen.includes(kind) ? null : kind });
            };
            return (
              <li key={message.id} className="chat-item">
                {newDay ? <p className="chat-day">{dayLabel(sentAt(message))}</p> : null}
                <article
                  className={`chat-msg ${mine ? 'is-mine' : ''} ${grouped ? 'is-grouped' : ''}`}
                >
                  <time className="chat-stamp">{clock(sentAt(message))}</time>
                  <div className="chat-column">
                    <MessageShell
                      id={message.id}
                      text={message.body}
                      chosen={chosen}
                      canEdit={mine}
                      canDelete={message.can_delete}
                      tabbable={message.id === lastId}
                      onReact={toggle}
                      onReply={() => {
                        answer(message);
                      }}
                      onEdit={() => {
                        startEditing(message);
                      }}
                      onRemove={() => {
                        actions.remove.mutate(message.id);
                        if (editing?.id === message.id) setEditing(null);
                        if (reply?.id === message.id) setReply(null);
                      }}
                    >
                      <div className="chat-bubble">
                        {grouped ? null : (
                          <header>
                            <strong>
                              <Link
                                to={`/authors/${message.author.slug}`}
                                title="Перейти на сторінку"
                              >
                                {message.author.alias}
                              </Link>
                              <UserBadge appearance={message.author.appearance} />
                              {mine ? ' · ти' : ''}
                            </strong>
                          </header>
                        )}
                        {quote ? (
                          <button
                            type="button"
                            className="chat-quote"
                            tabIndex={-1}
                            title="До повідомлення"
                            onClick={(event) => {
                              jumpTo(event.currentTarget, quote.id);
                            }}
                          >
                            <b>{quote.author}</b> {plain(quote.body)}
                          </button>
                        ) : null}
                        <p>
                          <RichText text={message.body} mentions />
                        </p>
                      </div>
                    </MessageShell>
                    {reactions.length ? (
                      <div className="chat-reactions">
                        {reactions.map(({ kind, count, mine: own }) => {
                          const found = REACTIONS.find((item) => item.kind === kind);
                          if (!found) return null;
                          return (
                            <button
                              data-kind={kind}
                              key={kind}
                              type="button"
                              className={own ? 'is-on' : ''}
                              aria-pressed={own}
                              aria-label={`${found.label}: ${String(count)}`}
                              onClick={() => {
                                toggle(kind);
                              }}
                            >
                              <found.Icon aria-hidden="true" size={15} /> {count}
                            </button>
                          );
                        })}
                      </div>
                    ) : null}
                  </div>
                </article>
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
            startEditing(messages.findLast((message) => message.mine));
          }}
          busy={actions.send.isPending || actions.edit.isPending}
          onSend={(body, done) => {
            actions.send.mutate(
              { channel, body, replyTo: reply?.id },
              {
                onSuccess: () => {
                  setReply(null);
                  done();
                },
              },
            );
          }}
        />
      </section>
    </div>
  );
}
