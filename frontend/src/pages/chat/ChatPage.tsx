import './chat.css';

import { ArrowDown } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { useMe } from '@/features/auth/session';
import {
  CHANNELS,
  type ChannelId,
  clock,
  dayLabel,
  edit,
  markSeen,
  type Message,
  ONLINE,
  react,
  remove,
  send,
  useChat,
} from '@/features/chat/chat';
import { ChatComposer } from '@/features/inbox/ChatComposer';
import { MessageShell } from '@/features/inbox/MessageShell';
import { type ReactionKind, REACTIONS } from '@/features/inbox/reactions';
import { jumpTo, useChatScroll } from '@/features/inbox/useChatScroll';
import { Avatar } from '@/features/shell/AppShell';
import { RichText } from '@/shared/components/RichText';
import { plain } from '@/shared/lib/rich';

/*
 * The common chat: everyone in one room, with a few themed channels. Messages from the same person in a
 * row are grouped, days are separated, any message can be answered or reacted to.
 */

export function ChatPage() {
  const me = useMe().data?.alias ?? 'Ти';
  const chat = useChat(me);
  const [channel, setChannel] = useState<ChannelId>('general');
  const [reply, setReply] = useState<Message | null>(null);
  const [editing, setEditing] = useState<Message | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const messages = chat.inChannel(channel);
  const current = CHANNELS.find((item) => item.id === channel) ?? CHANNELS[0];
  const people = [...new Set([me, ...ONLINE])];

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
          <p>
            <span className="chat-dot" aria-hidden="true" /> {people.length} зараз тут
          </p>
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
        <section className="chat-online" aria-labelledby="chat-online-title">
          <h2 id="chat-online-title">Зараз тут</h2>
          <ul>
            {people.map((who) => (
              <li key={who}>
                <Avatar name={who} size="sm" />
                <span>{who === me ? `${who} (ти)` : who}</span>
              </li>
            ))}
          </ul>
        </section>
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
            const newDay = !prev || dayLabel(prev.at) !== dayLabel(message.at);
            const grouped =
              !newDay &&
              prev.who === message.who &&
              message.at - prev.at < 5 * 60_000 &&
              !message.reply;
            const mine = message.mine ?? false;
            const reactions = Object.entries(message.reactions);
            const chosen = reactions
              .filter(([, who]) => who.includes(me))
              .map(([kind]) => kind as ReactionKind);
            const quote = message.reply;
            return (
              <li key={message.id} className="chat-item">
                {newDay ? <p className="chat-day">{dayLabel(message.at)}</p> : null}
                <article
                  className={`chat-msg ${mine ? 'is-mine' : ''} ${grouped ? 'is-grouped' : ''}`}
                >
                  <time className="chat-stamp">{clock(message.at)}</time>
                  <div className="chat-column">
                    <MessageShell
                      id={message.id}
                      text={message.text}
                      chosen={chosen}
                      canEdit={mine}
                      canDelete={mine}
                      tabbable={message.id === lastId}
                      onReact={(kind) => {
                        react(message.id, kind);
                      }}
                      onReply={() => {
                        answer(message);
                      }}
                      onEdit={() => {
                        startEditing(message);
                      }}
                      onRemove={() => {
                        remove(message.id);
                        if (editing?.id === message.id) setEditing(null);
                        if (reply?.id === message.id) setReply(null);
                      }}
                    >
                      <div className="chat-bubble">
                        {grouped ? null : (
                          <header>
                            <strong>{mine ? `${message.who} · ти` : message.who}</strong>
                          </header>
                        )}
                        {quote ? (
                          <button
                            type="button"
                            className="chat-quote"
                            tabIndex={-1}
                            title="До повідомлення"
                            onClick={(event) => {
                              // Saved replies keep the words, not the id of what they answer.
                              const source = messages.find(
                                (item) =>
                                  item.who === quote.who && item.text.startsWith(quote.text),
                              );
                              if (source) jumpTo(event.currentTarget, source.id);
                            }}
                          >
                            <b>{quote.who}</b> {plain(quote.text)}
                          </button>
                        ) : null}
                        <p>
                          <RichText text={message.text} mentions />
                        </p>
                      </div>
                    </MessageShell>
                    {reactions.length ? (
                      <div className="chat-reactions">
                        {reactions.map(([kind, who]) => {
                          const found = REACTIONS.find((item) => item.kind === kind);
                          if (!found) return null;
                          return (
                            <button
                              data-kind={kind}
                              key={kind}
                              type="button"
                              className={who.includes(me) ? 'is-on' : ''}
                              aria-pressed={who.includes(me)}
                              title={who.join(', ')}
                              aria-label={`${found.label}: ${String(who.length)}`}
                              onClick={() => {
                                react(message.id, kind);
                              }}
                            >
                              <found.Icon aria-hidden="true" size={15} /> {who.length}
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
          {messages.length === 0 ? (
            <li className="chat-empty">Тут ще тихо. Напиши перше повідомлення.</li>
          ) : null}
        </ol>
        {scroll.away ? (
          <div className="msg-down">
            <button type="button" aria-label="До останніх повідомлень" onClick={scroll.toFoot}>
              <ArrowDown aria-hidden="true" size={20} />
            </button>
          </div>
        ) : null}

        <ChatComposer
          key={channel}
          field={input}
          placeholder={`Написати в #${current.name}…`}
          answering={reply?.text}
          onStopAnswering={() => {
            setReply(null);
          }}
          editing={editing ? { id: editing.id, body: editing.text } : null}
          onStopEditing={() => {
            setEditing(null);
          }}
          onSave={(body, done) => {
            if (editing) edit(editing.id, body);
            done();
          }}
          onEditLast={() => {
            startEditing(messages.findLast((message) => message.mine));
          }}
          busy={false}
          onSend={(body, done) => {
            send(channel, me, body, reply ?? undefined);
            setReply(null);
            done();
          }}
        />
      </section>
    </div>
  );
}
