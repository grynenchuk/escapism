import './group-chat.css';

import { ArrowDown, ArrowLeft, Megaphone, Pin, PinOff, Trash2, VolumeX } from 'lucide-react';
import { type RefObject, useEffect, useRef, useState } from 'react';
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
  useTopicOrder,
  useTopicPins,
  useTopics,
} from '@/features/communities/chat';
import { NewTopic, TopicLink } from '@/features/communities/GroupTopics';
import { ChatComposer } from '@/features/inbox/ChatComposer';
import { HiddenNote } from '@/features/inbox/HiddenNote';
import { useHiding, withoutHidden } from '@/features/inbox/hidden';
import { GroupFace } from '@/features/inbox/InboxParts';
import { MessageItem } from '@/features/inbox/MessageItem';
import { drawn, quoteOf } from '@/features/inbox/messages';
import type { MessageExtra } from '@/features/inbox/MessageShell';
import { ChatWindow, PinsButton } from '@/features/inbox/Pins';
import { UnreadLine } from '@/features/inbox/UnreadLine';
import { useChatScroll } from '@/features/inbox/useChatScroll';
import { useUnread } from '@/features/inbox/useUnread';
import { clock, dayLabel } from '@/features/social/social';
import type { RichFieldElement } from '@/shared/components/RichField';
import { ErrorState } from '@/shared/components/ErrorState';
import { Skeleton } from '@/shared/components/Loader';
import { askConfirm } from '@/shared/popups/popups';

/** Of a message still on its way: nothing can be done to it yet. */
const PLAIN = {
  can_delete: false,
  pinned: false,
  can_pin: false,
  can_mute: false,
  muted: false,
};
const ROLES: Record<string, string | undefined> = {
  owner: 'власник',
  admin: 'адміністратор',
  moderator: 'модератор',
};

/**
 * A community's chat as one pane of the messages page: the community on top, its threads as tabs one tap
 * apart (on a wide screen they are in the list of chats instead), and the thread that is open. Without a thread in the address, the one with most to read opens.
 */
export function GroupChatPane({ slug, topicId }: { slug: string; topicId: string }) {
  const community = useCommunity(slug);
  const topics = useTopics(slug);
  const navigate = useNavigate();
  const { remove, update } = useTopicManage(slug);
  const scroller = useRef<HTMLDivElement>(null);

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
        {open ? <TopicPins key={open.id} slug={slug} topicId={open.id} thread={scroller} /> : null}
        {open && host ? (
          <button
            type="button"
            className="sp-action"
            aria-pressed={open.staff_only}
            aria-label="Пишуть лише керівники"
            title={
              open.staff_only
                ? 'Зараз пишуть лише керівники. Дозволити всім'
                : 'Зробити гілкою новин: писатимуть лише керівники'
            }
            disabled={update.isPending}
            onClick={() => {
              const staff_only = !open.staff_only;
              void askConfirm({
                title: staff_only ? 'Гілка новин?' : 'Дозволити писати всім?',
                message: staff_only
                  ? `У гілці «${open.title}» писатимуть лише власник, адміністратори й модератори. Читати зможуть усі.`
                  : `У гілці «${open.title}» знову писатимуть усі учасники.`,
                confirmLabel: 'Так',
              }).then((yes) => {
                if (yes) update.mutate({ id: open.id, staff_only });
              });
            }}
          >
            <Megaphone aria-hidden="true" size={18} />
          </button>
        ) : null}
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

      {open ? <Thread key={open.id} slug={slug} topic={open} scroller={scroller} /> : null}
    </section>
  );
}

/** What is pinned in the open thread. */
function TopicPins({
  slug,
  topicId,
  thread,
}: {
  slug: string;
  topicId: string;
  thread: RefObject<HTMLElement | null>;
}) {
  const pins = useTopicPins(slug, topicId).data ?? [];
  const { pin } = useTopicOrder(slug, topicId);
  return (
    <PinsButton
      chat={`topic.${topicId}`}
      pins={pins}
      thread={thread}
      onUnpin={(id) => {
        pin.mutate({ id, pinned: false });
      }}
      error={pin.error?.message}
    />
  );
}

/** The messages of one thread and the field to write in. Reading them marks them as read. */
function Thread({
  slug,
  topic,
  scroller,
}: {
  slug: string;
  topic: Topic;
  scroller: RefObject<HTMLDivElement | null>;
}) {
  const messages = useTopicMessages(slug, topic.id);
  const actions = useTopicActions(slug, topic.id);
  const markRead = useReadTopic(slug);
  const { pin, mute, error: refused } = useTopicOrder(slug, topic.id);
  const [muting, setMuting] = useState<ChatPost['author'] | null>(null);
  const [replyTo, setReplyTo] = useState<ChatPost | null>(null);
  const [editing, setEditing] = useState<ChatPost | null>(null);
  const field = useRef<RichFieldElement>(null);
  const hiding = useHiding();
  const list = withoutHidden(messages.data ?? [], hiding.gone);
  const lastId = list.at(-1)?.id;
  const me = useMe().data;
  const { send, outgoing } = actions;
  const shown: ChatPost[] = me
    ? [...list, ...outgoing.map((item) => ({ ...drawn(item), author: me, ...PLAIN }))]
    : list;
  // Where the reading stopped before this visit; the thread itself hears at once that it is read.
  const [since] = useState(topic.read_until);
  const unread = useUnread(topic.id, list, since, messages.isFetchedAfterMount);
  const { settled } = unread;
  const scroll = useChatScroll(
    scroller,
    shown.at(-1)?.id,
    shown.at(-1)?.mine ?? false,
    unread.first,
    settled,
  );

  // What arrives in an open thread is read; the lists and the badge hear of it.
  const { mutate: read } = markRead;
  useEffect(() => {
    if (lastId && settled) read(topic.id);
  }, [topic.id, lastId, settled, read]);

  const startEditing = (message: ChatPost | undefined) => {
    if (!message) return;
    setReplyTo(null);
    setEditing(message);
  };

  const extrasOf = (message: ChatPost): MessageExtra[] => [
    ...(message.can_pin
      ? [
          {
            label: message.pinned ? 'Відкріпити' : 'Закріпити',
            icon: message.pinned ? PinOff : Pin,
            onSelect: () => {
              pin.mutate({ id: message.id, pinned: !message.pinned });
            },
          },
        ]
      : []),
    ...(message.can_mute
      ? [
          {
            label: message.muted ? 'Повернути слово' : 'Попросити тиші…',
            icon: VolumeX,
            onSelect: () => {
              if (message.muted) mute.mutate({ who: message.author.slug, hours: null });
              else setMuting(message.author);
            },
          },
        ]
      : []),
  ];

  return (
    <>
      {muting ? (
        <ChatWindow
          title="Попросити тиші"
          onClose={() => {
            setMuting(null);
          }}
        >
          <div className="mute-choices">
            <p>
              {muting.alias} читатиме чат, але не писатиме в жодній гілці. Вихід зі спільноти цього
              не скасує. На скільки?
            </p>
            {(
              [
                [1, 'На годину'],
                [24, 'На добу'],
                [168, 'На тиждень'],
              ] as const
            ).map(([hours, label]) => (
              <button
                key={hours}
                type="button"
                onClick={() => {
                  mute.mutate({ who: muting.slug, hours });
                  setMuting(null);
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </ChatWindow>
      ) : null}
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
          const firstNew = message.id === unread.first;
          const newAuthor = newDay || firstNew || before.author.slug !== message.author.slug;
          return (
            <div key={message.id} className="chat-line">
              {newDay ? <p className="msg-day">{day}</p> : null}
              {firstNew ? <UnreadLine total={unread.ids.length} /> : null}
              <div className={`msg-group ${message.mine ? 'is-mine' : ''}`}>
                {newAuthor && !message.mine ? (
                  <Link to={`/authors/${message.author.slug}`} className="chat-author">
                    {message.author.alias}
                    <UserBadge appearance={message.author.appearance} />
                    {message.role && ROLES[message.role] ? (
                      <span className="chat-role">{ROLES[message.role]}</span>
                    ) : null}
                    {message.muted ? <span className="chat-role">мовчить</span> : null}
                  </Link>
                ) : null}
                <MessageItem
                  message={message}
                  outgoing={outgoing.find((item) => item.id === message.id)}
                  actions={actions.forMessage(message.id)}
                  canDelete={message.can_delete}
                  fresh={unread.ids.includes(message.id)}
                  tabbable={message.id === lastId}
                  extras={extrasOf(message)}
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
      {actions.failed || refused ? (
        <p className="sp-composer-error msg-error" role="alert">
          {refused?.message ?? 'Не вдалося. Спробуй ще раз.'}
        </p>
      ) : null}
      <HiddenNote onUndo={hiding.undo} />
      {!topic.can_write ? (
        <p className="chat-closed">
          {topic.muted_until
            ? `Керівники спільноти попросили тебе помовчати до ${new Date(topic.muted_until).toLocaleString('uk-UA', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}.`
            : 'Це гілка новин: пишуть лише керівники спільноти.'}
        </p>
      ) : (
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
      )}
    </>
  );
}
