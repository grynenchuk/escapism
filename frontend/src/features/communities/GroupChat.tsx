import './group-chat.css';

import { ArrowDown, ArrowLeft, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';

import { UserBadge } from '@/features/economy/Cosmetics';
import { useMe } from '@/features/auth/session';
import { useCommunity } from '@/features/communities/api';
import {
  type ChatPost,
  type Topic,
  useReadTopic,
  useTopicActions,
  useTopicManage,
  useTopicMessages,
  useTopics,
} from '@/features/communities/chat';
import { NewTopic, TopicLink } from '@/features/communities/GroupTopics';
import { ChatComposer } from '@/features/inbox/ChatComposer';
import { HiddenNote } from '@/features/inbox/HiddenNote';
import { useHiding, withoutHidden } from '@/features/inbox/hidden';
import { GroupFace } from '@/features/inbox/InboxParts';
import { MessageItem } from '@/features/inbox/MessageItem';
import { drawn, quoteOf } from '@/features/inbox/messages';
import { useChatScroll } from '@/features/inbox/useChatScroll';
import { clock, dayLabel } from '@/features/social/social';
import type { RichFieldElement } from '@/shared/components/RichField';
import { ErrorState } from '@/shared/components/ErrorState';
import { Skeleton } from '@/shared/components/Loader';
import { askConfirm } from '@/shared/popups/popups';

/**
 * A community's chat as one pane of the messages page: the community on top, its threads as tabs one tap
 * apart (on a wide screen they are in the list of chats instead), and the thread that is open. Without a thread in the address, the one with most to read opens.
 */
export function GroupChatPane({ slug, topicId }: { slug: string; topicId: string }) {
  const community = useCommunity(slug);
  const topics = useTopics(slug);
  const navigate = useNavigate();
  const { remove } = useTopicManage(slug);

  if (community.isPending || topics.isPending)
    return (
      <section className="msg-chat" aria-label="Чат спільноти">
        <div className="msg-chat-body">
          <Skeleton variant="chat" count={5} label="Відкриваємо чат…" />
        </div>
      </section>
    );
  if (community.isError || topics.isError)
    return (
      <section className="msg-chat" aria-label="Чат спільноти">
        <ErrorState
          compact
          title="Чат недоступний"
          text={(community.error ?? topics.error)?.message ?? ''}
          onRetry={() => void topics.refetch()}
        />
      </section>
    );

  const list = topics.data;
  const role = community.data.my_role;
  const host = role === 'owner' || role === 'admin';
  const staff = host || role === 'moderator';
  const open = list.find((item) => item.id === topicId);
  if (!open && list[0]) {
    // The thread with the most to read, otherwise the liveliest (the server sends them in that order).
    const first = [...list].sort((a, b) => b.unread - a.unread)[0] ?? list[0];
    return <Navigate replace to={`/messages/c/${slug}/${first.id}`} />;
  }

  return (
    <section className="msg-chat" aria-label={`Чат спільноти ${community.data.name}`}>
      <header className="msg-chat-head">
        <Link to="/messages" className="sp-action msg-back" aria-label="До розмов">
          <ArrowLeft aria-hidden="true" size={20} />
        </Link>
        <Link to={`/communities/${slug}`} className="gc-head-who" title="Відкрити спільноту">
          <GroupFace chat={{ name: community.data.name, avatar_url: community.data.avatar_url }} />
          <span>
            <strong>{community.data.name}</strong>
            <small>
              {community.data.members_count} учасн. · {list.length}{' '}
              {list.length === 1 ? 'гілка' : 'гілок'}
            </small>
          </span>
        </Link>
        {open && host && list.length > 1 ? (
          <button
            type="button"
            className="sp-action"
            aria-label={`Видалити гілку «${open.title}»`}
            disabled={remove.isPending}
            onClick={() => {
              void askConfirm({
                title: 'Видалити гілку?',
                message: `Гілку «${open.title}» буде видалено з усіма повідомленнями.`,
                confirmLabel: 'Видалити',
                danger: true,
              }).then((yes) => {
                if (yes)
                  remove.mutate(open.id, {
                    onSuccess: () => void navigate(`/messages/c/${slug}`, { replace: true }),
                  });
              });
            }}
          >
            <Trash2 aria-hidden="true" size={18} />
          </button>
        ) : null}
      </header>

      {list.length > 1 || staff ? (
        <nav className="gc-topics" aria-label="Гілки чату">
          {list.map((item) => (
            <TopicLink key={item.id} slug={slug} topic={item} active={item.id === open?.id} />
          ))}
          {staff ? <NewTopic slug={slug} /> : null}
        </nav>
      ) : null}

      {open ? <Thread key={open.id} slug={slug} topic={open} /> : null}
    </section>
  );
}

/** The messages of one thread and the field to write in. Reading them marks them as read. */
function Thread({ slug, topic }: { slug: string; topic: Topic }) {
  const messages = useTopicMessages(slug, topic.id);
  const actions = useTopicActions(slug, topic.id);
  const markRead = useReadTopic(slug);
  const [replyTo, setReplyTo] = useState<ChatPost | null>(null);
  const [editing, setEditing] = useState<ChatPost | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const field = useRef<RichFieldElement>(null);
  const hiding = useHiding();
  const list = withoutHidden(messages.data ?? [], hiding.gone);
  const lastId = list.at(-1)?.id;
  const me = useMe().data;
  const { send, outgoing } = actions;
  const shown: ChatPost[] = me
    ? [...list, ...outgoing.map((item) => ({ ...drawn(item), author: me, can_delete: false }))]
    : list;
  const scroll = useChatScroll(scroller, shown.at(-1)?.id, shown.at(-1)?.mine ?? false);

  // What arrives in an open thread is read; the lists and the badge hear of it.
  const { mutate: read } = markRead;
  useEffect(() => {
    if (lastId) read(topic.id);
  }, [topic.id, lastId, read]);

  const startEditing = (message: ChatPost | undefined) => {
    if (!message) return;
    setReplyTo(null);
    setEditing(message);
  };

  return (
    <>
      <div
        className="msg-chat-body"
        ref={scroller}
        onScroll={scroll.onScroll}
        data-thread
        aria-live="polite"
      >
        {messages.isPending ? <Skeleton variant="chat" count={5} /> : null}
        {messages.isError ? (
          <ErrorState
            compact
            title="Повідомлення не завантажились"
            onRetry={() => void messages.refetch()}
          />
        ) : null}
        {messages.data && !messages.data.length && !outgoing.length ? (
          <p className="sp-empty">Почніть розмову першими.</p>
        ) : null}
        {list.length ? (
          <p className="msg-hint">
            Торкнися повідомлення — реакції й дії. Потягни праворуч — відповідь. Напиши @, щоб
            згадати учасника.
          </p>
        ) : null}
        {shown.map((message, index) => {
          const before = shown[index - 1];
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
                    <UserBadge appearance={message.author.appearance} />
                  </Link>
                ) : null}
                <MessageItem
                  message={message}
                  outgoing={outgoing.find((item) => item.id === message.id)}
                  actions={actions.forMessage(message.id)}
                  canDelete={message.can_delete}
                  tabbable={message.id === lastId}
                  onEdit={() => {
                    startEditing(message);
                  }}
                  onHide={() => {
                    hiding.hide(message.id);
                    if (editing?.id === message.id) setEditing(null);
                    if (replyTo?.id === message.id) setReplyTo(null);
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
      {actions.failed ? (
        <p className="sp-composer-error msg-error" role="alert">
          Не вдалося. Спробуй ще раз.
        </p>
      ) : null}
      <HiddenNote onUndo={hiding.undo} />
      <ChatComposer
        field={field}
        community={slug}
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
        busy={false}
        onSend={(body, done) => {
          send({ body, quote: replyTo ? quoteOf(replyTo) : undefined });
          setReplyTo(null);
          done();
        }}
      />
    </>
  );
}
