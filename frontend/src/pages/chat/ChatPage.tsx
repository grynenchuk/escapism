import './chat.css';

import {
  BookOpen,
  Check,
  CornerUpLeft,
  Flame,
  Heart,
  Laugh,
  type LucideIcon,
  Pencil,
  Send,
  SmilePlus,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react';
import { type SyntheticEvent, type KeyboardEvent, useEffect, useRef, useState } from 'react';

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
  REACTIONS,
  react,
  remove,
  send,
  useChat,
} from '@/features/chat/chat';
import { Avatar } from '@/features/shell/AppShell';

/*
 * The common chat: everyone in one room, with a few themed channels. Messages from the same person in a
 * row are grouped, days are separated, any message can be answered or reacted to.
 */

const ICONS: Record<string, LucideIcon> = {
  like: Heart,
  fire: Flame,
  laugh: Laugh,
  bravo: ThumbsUp,
  book: BookOpen,
};
const LABELS: Record<string, string> = {
  like: 'Подобається',
  fire: 'Вогонь',
  laugh: 'Смішно',
  bravo: 'Браво',
  book: 'До читання',
};

function ReactionIcon({ id }: { id: string }) {
  const Icon = ICONS[id];
  return Icon ? <Icon aria-hidden="true" size={15} /> : null;
}

export function ChatPage() {
  const me = useMe().data?.alias ?? 'Ти';
  const chat = useChat(me);
  const [channel, setChannel] = useState<ChannelId>('general');
  const [reply, setReply] = useState<Message | null>(null);
  const [picker, setPicker] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const list = useRef<HTMLOListElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const messages = chat.inChannel(channel);
  const current = CHANNELS.find((item) => item.id === channel) ?? CHANNELS[0];
  const people = [...new Set([me, ...ONLINE])];

  useEffect(() => {
    markSeen(channel);
  }, [channel, messages.length]);

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: 'instant' });
  }, [channel, messages.length]);

  const submit = (event?: SyntheticEvent) => {
    event?.preventDefault();
    send(channel, me, draft, reply ?? undefined);
    setDraft('');
    setReply(null);
    input.current?.focus();
  };

  const onKey = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      submit();
    }
    if (event.key === 'Escape') setReply(null);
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

        <ol ref={list} className="chat-list" aria-live="polite">
          {messages.map((message, at) => {
            const prev = messages[at - 1];
            const newDay = !prev || dayLabel(prev.at) !== dayLabel(message.at);
            const grouped =
              !newDay &&
              prev.who === message.who &&
              message.at - prev.at < 5 * 60_000 &&
              !message.reply;
            return (
              <li key={message.id} className="chat-item">
                {newDay ? <p className="chat-day">{dayLabel(message.at)}</p> : null}
                <article
                  className={`chat-msg ${message.mine ? 'is-mine' : ''} ${grouped ? 'is-grouped' : ''}`}
                >
                  <time className="chat-stamp">{clock(message.at)}</time>
                  <div className="chat-bubble">
                    {grouped ? null : (
                      <header>
                        <strong>{message.mine ? `${message.who} · ти` : message.who}</strong>
                      </header>
                    )}
                    {message.reply ? (
                      <blockquote className="chat-quote">
                        <b>{message.reply.who}</b> {message.reply.text}
                      </blockquote>
                    ) : null}
                    {editing === message.id ? (
                      <form
                        className="chat-edit"
                        onSubmit={(event) => {
                          event.preventDefault();
                          if (!editDraft.trim()) return;
                          edit(message.id, editDraft);
                          setEditing(null);
                        }}
                      >
                        <textarea
                          aria-label="Редагувати повідомлення"
                          maxLength={2000}
                          value={editDraft}
                          onChange={(event) => {
                            setEditDraft(event.target.value);
                          }}
                        />
                        <button type="submit" aria-label="Зберегти" disabled={!editDraft.trim()}>
                          <Check size={15} />
                        </button>
                        <button
                          type="button"
                          aria-label="Скасувати"
                          onClick={() => {
                            setEditing(null);
                          }}
                        >
                          <X size={15} />
                        </button>
                      </form>
                    ) : (
                      <p>{message.text}</p>
                    )}
                    {Object.keys(message.reactions).length ? (
                      <div className="chat-reactions">
                        {Object.entries(message.reactions).map(([emoji, who]) => (
                          <button
                            data-kind={emoji}
                            key={emoji}
                            type="button"
                            className={who.includes(me) ? 'is-on' : ''}
                            aria-pressed={who.includes(me)}
                            title={who.join(', ')}
                            aria-label={`${LABELS[emoji] ?? emoji}: ${String(who.length)}`}
                            onClick={() => {
                              react(message.id, emoji);
                            }}
                          >
                            <ReactionIcon id={emoji} /> {who.length}
                          </button>
                        ))}
                      </div>
                    ) : null}
                  </div>
                  <div className="chat-tools">
                    <button
                      type="button"
                      aria-label="Реакція"
                      onClick={() => {
                        setPicker(picker === message.id ? null : message.id);
                      }}
                    >
                      <SmilePlus aria-hidden="true" size={16} />
                    </button>
                    <button
                      type="button"
                      aria-label="Відповісти"
                      onClick={() => {
                        setReply(message);
                        input.current?.focus();
                      }}
                    >
                      <CornerUpLeft aria-hidden="true" size={16} />
                    </button>
                    {message.mine ? (
                      <button
                        type="button"
                        aria-label="Редагувати"
                        onClick={() => {
                          setEditDraft(message.text);
                          setEditing(message.id);
                        }}
                      >
                        <Pencil aria-hidden="true" size={16} />
                      </button>
                    ) : null}
                    {message.mine ? (
                      <button
                        type="button"
                        aria-label="Видалити"
                        onClick={() => {
                          remove(message.id);
                        }}
                      >
                        <Trash2 aria-hidden="true" size={16} />
                      </button>
                    ) : null}
                    {picker === message.id ? (
                      <span className="chat-picker" role="menu">
                        {REACTIONS.map((emoji) => (
                          <button
                            data-kind={emoji}
                            key={emoji}
                            type="button"
                            role="menuitem"
                            aria-label={LABELS[emoji]}
                            onClick={() => {
                              react(message.id, emoji);
                              setPicker(null);
                            }}
                          >
                            <ReactionIcon id={emoji} />
                          </button>
                        ))}
                      </span>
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

        <form className="chat-compose" onSubmit={submit}>
          {reply ? (
            <p className="chat-replying">
              <CornerUpLeft aria-hidden="true" size={14} />
              <span>
                Відповідь для <b>{reply.who}</b>: {reply.text}
              </span>
              <button
                type="button"
                aria-label="Скасувати відповідь"
                onClick={() => {
                  setReply(null);
                }}
              >
                <X aria-hidden="true" size={14} />
              </button>
            </p>
          ) : null}
          <div className="chat-compose-row">
            <label htmlFor="chat-input" className="sr-only">
              Повідомлення в #{current.name}
            </label>
            <textarea
              id="chat-input"
              ref={input}
              rows={1}
              maxLength={2000}
              value={draft}
              placeholder={`Написати в #${current.name}…`}
              onChange={(event) => {
                setDraft(event.target.value);
              }}
              onKeyDown={onKey}
            />
            <button
              type="submit"
              className="chat-send"
              disabled={!draft.trim()}
              aria-label="Надіслати"
            >
              <Send aria-hidden="true" size={19} />
            </button>
          </div>
          <p className="chat-hint">Enter — надіслати · Shift+Enter — новий рядок</p>
        </form>
      </section>
    </div>
  );
}
