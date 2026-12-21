import '@/features/social/social.css';
import '@/pages/inbox/inbox.css';
import './community-chat.css';

import { ArrowDown, ArrowLeft, Hash, Plus, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';

import { useCommunity } from '@/features/communities/api';
import {
  type ChatPost,
  type Topic,
  useTopicActions,
  useTopicManage,
  useTopicMessages,
  useTopics,
} from '@/features/communities/chat';
import { ChatComposer } from '@/features/inbox/ChatComposer';
import { MessageItem } from '@/features/inbox/MessageItem';
import { useChatScroll } from '@/features/inbox/useChatScroll';
import { clock, dayLabel } from '@/features/social/social';
import { ErrorState } from '@/shared/components/ErrorState';
import { Loader, Skeleton } from '@/shared/components/Loader';
import { useBack } from '@/shared/lib/useBack';
import { useFullScreenChat } from '@/shared/lib/useFullScreenChat';
import { plain } from '@/shared/lib/rich';

/** /communities/:slug/chat: the threads of a community beside the one that is open. */
export function CommunityChatPage() {
  const { slug = '', topic = '' } = useParams();
  // On phones an open thread takes the whole screen, as a private conversation does.
  useFullScreenChat(Boolean(topic));
  const community = useCommunity(slug);
  const topics = useTopics(slug);
  const open = topics.data?.find((item) => item.id === topic);

  if (community.isPending || topics.isPending) return <Loader full label="Відкриваємо чат…" />;
  if (community.isError || topics.isError)
    return (
      <ErrorState
        title="Чат недоступний"
        text={(community.error ?? topics.error)?.message ?? ''}
        onRetry={() => void topics.refetch()}
        back={{ to: '/community', label: 'До спільнот' }}
      />
    );
  const role = community.data.my_role;
  const host = role === 'owner' || role === 'admin';

  return (
    <div className={`msg ${open ? 'has-chat' : ''}`}>
      <title>{`Чат · ${community.data.name} · Escapism`}</title>
      <Topics
        slug={slug}
        name={community.data.name}
        topics={topics.data}
        activeId={topic}
        staff={host || role === 'moderator'}
      />
      {open ? (
        <Thread key={open.id} slug={slug} topic={open} host={host && topics.data.length > 1} />
      ) : (
        <div className="msg-placeholder">
          <Hash aria-hidden="true" size={44} />
          <p>Обери гілку ліворуч.</p>
        </div>
      )}
    </div>
  );
}

function Topics({
  slug,
  name,
  topics,
  activeId,
  staff,
}: {
  slug: string;
  name: string;
  topics: Topic[];
  activeId: string;
  staff: boolean;
}) {
  const { add } = useTopicManage(slug);
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  return (
    <aside className="msg-list" aria-label="Гілки">
      <div className="msg-list-head">
        <Link to={`/communities/${slug}`} className="chat-back">
          <ArrowLeft aria-hidden="true" size={16} /> До спільноти
        </Link>
        <h1 className="sp-page-title">{name}</h1>
      </div>
      <div className="msg-list-body">
        {topics.map((item) => (
          <Link
            key={item.id}
            to={`/communities/${slug}/chat/${item.id}`}
            className={`sp-row chat-topic ${item.id === activeId ? 'is-active' : ''}`}
            aria-current={item.id === activeId ? 'page' : undefined}
          >
            <Hash aria-hidden="true" size={20} />
            <span className="sp-row-text">
              <strong>{item.title}</strong>
              <small>
                {item.last_message
                  ? `${item.last_author ?? ''}: ${plain(item.last_message)}`
                  : 'Ще тихо'}
              </small>
            </span>
            {item.last_message_at ? (
              <span className="sp-row-meta">{dayLabel(item.last_message_at)}</span>
            ) : null}
          </Link>
        ))}
        {staff ? (
          <form
            className="chat-new-topic"
            onSubmit={(event) => {
              event.preventDefault();
              const wanted = title.trim();
              if (!wanted || add.isPending) return;
              add.mutate(wanted, {
                onSuccess: (made) => {
                  setTitle('');
                  void navigate(`/communities/${slug}/chat/${made.id}`);
                },
              });
            }}
          >
            <input
              aria-label="Назва нової гілки"
              placeholder="Нова гілка…"
              maxLength={80}
              value={title}
              onChange={(event) => {
                setTitle(event.target.value);
              }}
            />
            <button type="submit" aria-label="Створити гілку" disabled={!title.trim()}>
              <Plus aria-hidden="true" size={18} />
            </button>
          </form>
        ) : null}
        {add.isError ? (
          <p className="sp-composer-error" role="alert">
            {add.error.message}
          </p>
        ) : null}
      </div>
    </aside>
  );
}

function Thread({ slug, topic, host }: { slug: string; topic: Topic; host: boolean }) {
  const messages = useTopicMessages(slug, topic.id);
  const actions = useTopicActions(slug, topic.id);
  const { remove } = useTopicManage(slug);
  const navigate = useNavigate();
  const back = useBack(`/communities/${slug}/chat`);
  const [replyTo, setReplyTo] = useState<ChatPost | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const list = messages.data ?? [];

  const [editing, setEditing] = useState<ChatPost | null>(null);
  const lastId = list.at(-1)?.id;
  const scroll = useChatScroll(scroller, lastId, list.at(-1)?.mine ?? false);
  const startEditing = (message: ChatPost | undefined) => {
    if (!message) return;
    setReplyTo(null);
    setEditing(message);
  };

  return (
    <section className="msg-chat" aria-label={`Гілка ${topic.title}`}>
      <header className="msg-chat-head">
        <Link
          to={`/communities/${slug}/chat`}
          onClick={back}
          className="sp-action msg-back"
          aria-label="До гілок"
        >
          <ArrowLeft aria-hidden="true" size={20} />
        </Link>
        <span className="msg-chat-who">
          <Hash aria-hidden="true" size={20} />
          <strong>{topic.title}</strong>
        </span>
        {host ? (
          <button
            type="button"
            className="sp-action"
            aria-label="Видалити гілку"
            disabled={remove.isPending}
            onClick={() => {
              if (window.confirm(`Видалити гілку «${topic.title}» з усіма повідомленнями?`))
                remove.mutate(topic.id, {
                  onSuccess: () => void navigate(`/communities/${slug}/chat`),
                });
            }}
          >
            <Trash2 aria-hidden="true" size={18} />
          </button>
        ) : null}
      </header>

      <div
        className="msg-chat-body"
        ref={scroller}
        onScroll={scroll.onScroll}
        data-thread
        aria-live="polite"
      >
        {messages.isPending ? <Skeleton variant="line" count={4} /> : null}
        {messages.isError ? (
          <ErrorState
            compact
            title="Повідомлення не завантажились"
            onRetry={() => void messages.refetch()}
          />
        ) : null}
        {messages.data && !list.length ? (
          <p className="sp-empty">Почніть розмову першими.</p>
        ) : null}
        {list.length ? (
          <p className="msg-hint">
            Торкнися повідомлення — реакції й дії. Потягни праворуч — відповідь.
          </p>
        ) : null}
        {list.map((message, index) => {
          const before = list[index - 1];
          const day = dayLabel(message.created_at);
          const newDay = !before || dayLabel(before.created_at) !== day;
          const newAuthor = newDay || before.author.slug !== message.author.slug;
          return (
            <div key={message.id} className="chat-line">
              {newDay ? <p className="msg-day">{day}</p> : null}
              <div className={`msg-group ${message.mine ? 'is-mine' : ''}`}>
                {newAuthor && !message.mine ? (
                  <Link to={`/authors/${message.author.slug}`} className="chat-author">
                    {message.author.alias}
                  </Link>
                ) : null}
                <MessageItem
                  message={message}
                  actions={actions.forMessage(message.id)}
                  canDelete={message.can_delete}
                  tabbable={message.id === lastId}
                  onEdit={() => {
                    startEditing(message);
                  }}
                  onReply={() => {
                    setEditing(null);
                    setReplyTo(message);
                    field.current?.focus();
                  }}
                />
                <time dateTime={message.created_at}>{clock(message.created_at)}</time>
              </div>
            </div>
          );
        })}
      </div>

      {scroll.away ? (
        <div className="msg-down">
          <button type="button" aria-label="До останніх повідомлень" onClick={scroll.toFoot}>
            <ArrowDown aria-hidden="true" size={20} />
          </button>
        </div>
      ) : null}
      {actions.failed || actions.send.isError ? (
        <p className="sp-composer-error msg-error" role="alert">
          Не вдалося. Спробуй ще раз.
        </p>
      ) : null}
      <ChatComposer
        field={field}
        editing={editing}
        onStopEditing={() => {
          setEditing(null);
        }}
        onSave={(body, done) => {
          if (editing) actions.forMessage(editing.id).edit(body, done);
        }}
        onEditLast={() => {
          startEditing(list.findLast((message) => message.mine));
        }}
        answering={replyTo?.body}
        onStopAnswering={() => {
          setReplyTo(null);
        }}
        busy={actions.send.isPending}
        onSend={(body, done) => {
          actions.send.mutate(
            { body, replyTo: replyTo?.id },
            {
              onSuccess: () => {
                setReplyTo(null);
                done();
              },
            },
          );
        }}
      />
    </section>
  );
}
