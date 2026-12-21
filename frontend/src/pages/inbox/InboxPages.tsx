import { UserBadge } from '@/features/economy/Cosmetics';
import '@/features/social/social.css';
import './inbox.css';

import { useQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowLeft, Bell, CheckCheck, MessageCircle, Settings2 } from 'lucide-react';
import { type CSSProperties, Fragment, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';

import { ConversationRow, KIND, NoteRow } from '@/features/inbox/InboxParts';
import { ChatComposer } from '@/features/inbox/ChatComposer';
import { MessageItem } from '@/features/inbox/MessageItem';
import { useChatScroll } from '@/features/inbox/useChatScroll';
import { Avatar } from '@/features/shell/AppShell';
import {
  type ChatMessage,
  clock,
  dayLabel,
  useConversation,
  useConversations,
  useMessages,
  useNotifications,
  useOpenConversation,
  useReadConversation,
  useReadNotifications,
  useSendMessage,
  useDeleteMessage,
  useEditMessage,
  useReactToMessage,
  type Notification,
  useCounts,
} from '@/features/social/social';
import { api, unwrap } from '@/shared/api/client';
import { ErrorState } from '@/shared/components/ErrorState';
import { SearchField } from '@/shared/components/SearchField';
import { Skeleton } from '@/shared/components/Loader';
import { useBack } from '@/shared/lib/useBack';
import { useFullScreenChat } from '@/shared/lib/useFullScreenChat';
import { Masthead } from '@/shared/components/Masthead';

/* ---------------------------------------------------------------- notifications */

type Kind = Notification['kind'];

function bucket(note: Notification): string {
  const hours = (Date.now() - Date.parse(note.created_at)) / 3_600_000;
  if (hours < 24) return 'Сьогодні';
  if (hours < 24 * 7) return 'Цього тижня';
  return 'Раніше';
}

const KIND_LABELS: Record<Kind, string> = {
  like: 'Вподобання',
  reply: 'Відповіді',
  follow: 'Нові читачі',
  mention: 'Згадки',
  community_invite: 'Спільноти',
  event_invite: 'Запрошення на події',
  team_invite: 'Команди подій',
  event_changed: 'Зміни в подіях',
  event_cancelled: 'Скасовані події',
  contest_results: 'Конкурси',
  contest_published: 'Нові конкурси',
  contest_closing: 'Строки конкурсів',
  contest_joined: 'Участь у конкурсах',
  contest_full: 'Місця в конкурсах',
  contest_changed: 'Зміни конкурсів',
  contest_cancelled: 'Скасовані конкурси',
  contest_judge_invite: 'Запрошення судити',
  contest_judging: 'Суддівство',
  duel_challenge: 'Виклики на дуель',
  duel_update: 'Дуелі',
};

export function NotificationsPage() {
  const read = useReadNotifications();
  // Filters live in the address, so coming back from a post or a profile finds them as they were.
  const [params, setParams] = useSearchParams();
  const onlyUnread = params.get('unread') === '1';
  const kind = params.get('kind') as Kind | null;
  const notes = useNotifications(onlyUnread);
  const unreadCount = useCounts().notifications;
  const setFilter = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true, preventScrollReset: true });
  };
  const setOnlyUnread = (value: boolean) => {
    setFilter('unread', value ? '1' : null);
  };
  const setKind = (value: Kind | null) => {
    setFilter('kind', value);
  };
  const all = notes.data?.pages.flat() ?? [];
  const shown = kind ? all.filter((note) => note.kind === kind) : all;

  return (
    <div className="nt-page">
      <title>Сповіщення · Escapism</title>
      <div className="nt-layout">
        <div className="nt-head">
          <Masthead
            kicker="Події"
            title="Сповіщення"
            lead={
              unreadCount
                ? `${String(unreadCount)} ${unreadCount === 1 ? 'нова подія' : 'нових подій'}`
                : 'Усе прочитано'
            }
            actions={
              <>
                <button
                  type="button"
                  className="sp-button is-quiet nt-read-all"
                  disabled={!unreadCount || read.isPending}
                  onClick={() => {
                    read.mutate(undefined);
                  }}
                >
                  <CheckCheck aria-hidden="true" size={16} /> Прочитати всі
                </button>
                <Link
                  to="/account#notifications"
                  className="sp-button is-quiet nt-settings"
                  aria-label="Налаштувати сповіщення"
                  title="Налаштувати сповіщення"
                >
                  <Settings2 aria-hidden="true" size={18} />
                </Link>
              </>
            }
          />
        </div>

        <section className="nt-panel" aria-label="Список сповіщень">
          <div className="sp-tabs nt-tabs" role="tablist" aria-label="Які сповіщення показувати">
            <button
              type="button"
              role="tab"
              aria-selected={!onlyUnread}
              onClick={() => {
                setOnlyUnread(false);
              }}
            >
              Усі
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={onlyUnread}
              onClick={() => {
                setOnlyUnread(true);
              }}
            >
              Непрочитані{unreadCount ? <span className="nt-tab-count">{unreadCount}</span> : null}
            </button>
          </div>

          {notes.isPending ? (
            <Skeleton variant="line" count={6} label="Завантажуємо сповіщення…" />
          ) : null}
          {notes.isError ? (
            <ErrorState
              compact
              title="Сповіщення не завантажились"
              onRetry={() => void notes.refetch()}
            />
          ) : null}
          {notes.data && !shown.length ? (
            <div className="sp-empty">
              <Bell aria-hidden="true" size={40} />
              <strong>{onlyUnread || kind ? 'Тут порожньо' : 'Поки що тихо'}</strong>
              <p>
                {onlyUnread || kind
                  ? 'Під цей вибір подій немає.'
                  : 'Коли хтось вподобає твій коментар, відповість на нього чи стежитиме за тобою, ти побачиш це тут.'}
              </p>
              {onlyUnread || kind ? null : (
                <Link to="/discussions" className="sp-button is-quiet">
                  До обговорень
                </Link>
              )}
            </div>
          ) : null}
          {shown.map((note, index) => {
            const label = bucket(note);
            const previous = shown[index - 1];
            const heading = previous && bucket(previous) === label ? null : label;
            return (
              <Fragment key={note.id}>
                {heading ? <p className="sp-section-label">{heading}</p> : null}
                <NoteRow note={note} />
              </Fragment>
            );
          })}
          {notes.hasNextPage ? (
            <div className="sp-more">
              <button
                type="button"
                className="sp-button is-quiet"
                disabled={notes.isFetchingNextPage}
                onClick={() => void notes.fetchNextPage()}
              >
                {notes.isFetchingNextPage ? 'Завантажуємо…' : 'Показати ще'}
              </button>
            </div>
          ) : null}
        </section>

        <aside className="nt-aside" aria-label="Огляд подій">
          <h2 className="nt-aside-title">За типом</h2>
          <div className="nt-kinds" role="group" aria-label="Показати тип подій">
            {(Object.keys(KIND_LABELS) as Kind[]).map((id) => {
              const Icon = KIND[id].icon;
              const count = all.filter((note) => note.kind === id).length;
              // Only the kinds there is something of, besides the three that are always offered.
              if (!count && !['like', 'reply', 'follow'].includes(id)) return null;
              return (
                <button
                  key={id}
                  type="button"
                  className={count ? 'nt-kind' : 'nt-kind is-empty'}
                  aria-pressed={kind === id}
                  style={{ '--tone': KIND[id].tone } as CSSProperties}
                  onClick={() => {
                    setKind(kind === id ? null : id);
                  }}
                >
                  <span className="nt-kind-icon">
                    <Icon aria-hidden="true" size={16} />
                  </span>
                  <span className="nt-kind-label">{KIND_LABELS[id]}</span>
                  <span className="nt-kind-count">{count}</span>
                </button>
              );
            })}
          </div>
        </aside>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- messages */

function ConversationList({ activeId }: { activeId: string }) {
  const chats = useConversations();
  const open = useOpenConversation();
  const navigate = useNavigate();
  const [term, setTerm] = useState('');
  const text = term.trim().replace(/^@/, '').toLowerCase();
  const people = useQuery({
    queryKey: ['people', text],
    queryFn: () => unwrap(api.GET('/api/v1/people', { params: { query: { q: text } } })),
    enabled: text.length >= 2,
  });
  const shown = (chats.data ?? []).filter((chat) =>
    `${chat.with.alias} ${chat.with.slug}`.toLowerCase().includes(text),
  );
  const known = new Set(chats.data?.map((chat) => chat.with.slug));
  const strangers = (people.data ?? []).filter((person) => !known.has(person.slug)).slice(0, 6);

  return (
    <aside className="msg-list" aria-label="Розмови">
      <div className="msg-list-head">
        <h1 className="sp-page-title">Повідомлення</h1>
        <SearchField
          label="Пошук розмов і людей"
          placeholder="Пошук або нова розмова"
          value={term}
          onChange={setTerm}
        />
      </div>
      <div className="msg-list-body">
        {chats.isPending ? (
          <Skeleton variant="line" count={5} label="Завантажуємо розмови…" />
        ) : null}
        {chats.isError ? (
          <ErrorState
            compact
            title="Розмови не завантажились"
            onRetry={() => void chats.refetch()}
          />
        ) : null}
        {shown.map((chat) => (
          <ConversationRow key={chat.id} chat={chat} active={chat.id === activeId} />
        ))}
        {strangers.length ? <p className="sp-section-label">Почати розмову</p> : null}
        {strangers.map((person) => (
          <button
            key={person.slug}
            type="button"
            className="sp-row msg-person"
            disabled={open.isPending}
            onClick={() => {
              open.mutate(person.slug, {
                onSuccess: (chat) => {
                  setTerm('');
                  void navigate(`/messages/${chat.id}`);
                },
              });
            }}
          >
            <span className="sp-row-face">
              <Avatar name={person.alias} appearance={person.appearance} />
            </span>
            <span className="sp-row-text">
              <strong>
                {person.alias}
                <UserBadge appearance={person.appearance} />
              </strong>
              <small>@{person.slug}</small>
            </span>
            <span className="sp-row-meta">
              <MessageCircle aria-hidden="true" size={18} />
            </span>
          </button>
        ))}
        {text.length === 1 && chats.data && !shown.length ? (
          <p className="sp-empty">Напиши щонайменше дві літери.</p>
        ) : null}
        {chats.data && !chats.data.length && !text ? (
          <div className="sp-empty">
            <MessageCircle aria-hidden="true" size={40} />
            <strong>Ще немає розмов</strong>
            <p>Знайди людину в пошуку вище або натисни «Написати» на сторінці автора.</p>
          </div>
        ) : null}
        {text.length >= 2 && people.data && !shown.length && !strangers.length ? (
          <p className="sp-empty">Нікого не знайдено.</p>
        ) : null}
      </div>
    </aside>
  );
}

/** Messages in a row from the same person within five minutes share one group and one time stamp. */
function groupsOf(messages: ChatMessage[]) {
  const out: { day: string; mine: boolean; items: ChatMessage[] }[] = [];
  for (const message of messages) {
    const day = dayLabel(message.created_at);
    const last = out.at(-1);
    const lastItem = last?.items.at(-1);
    const close =
      last &&
      lastItem &&
      last.day === day &&
      last.mine === message.mine &&
      Date.parse(message.created_at) - Date.parse(lastItem.created_at) < 5 * 60_000;
    if (close) last.items.push(message);
    else out.push({ day, mine: message.mine, items: [message] });
  }
  return out;
}

function ChatView({ id }: { id: string }) {
  const backToList = useBack('/messages');
  const head = useConversation(id);
  const messages = useMessages(id);
  const chatGroups = groupsOf(messages.data ?? []);
  const send = useSendMessage(id);
  const markRead = useReadConversation();
  const edit = useEditMessage(id);
  const react = useReactToMessage(id);
  const remove = useDeleteMessage(id);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const [editing, setEditing] = useState<ChatMessage | null>(null);
  const lastId = messages.data?.at(-1)?.id;
  const scroll = useChatScroll(scroller, lastId, messages.data?.at(-1)?.mine ?? false);
  const startEditing = (message: ChatMessage | undefined) => {
    if (!message) return;
    setReplyTo(null);
    setEditing(message);
  };

  // A new message in an open conversation is a read one.
  const { mutate: read } = markRead;
  useEffect(() => {
    if (lastId) read(id);
  }, [id, lastId, read]);

  const other = head.data?.with;

  return (
    <section className="msg-chat" aria-label={other ? `Розмова з ${other.alias}` : 'Розмова'}>
      <header className="msg-chat-head">
        <Link
          to="/messages"
          onClick={backToList}
          className="sp-action msg-back"
          aria-label="До розмов"
        >
          <ArrowLeft aria-hidden="true" size={20} />
        </Link>
        {other ? (
          <Link to={`/authors/${other.slug}`} className="msg-chat-who">
            <Avatar name={other.alias} appearance={other.appearance} />
            <span>
              <strong>
                {other.alias}
                <UserBadge appearance={other.appearance} />
              </strong>
              <small>@{other.slug}</small>
            </span>
          </Link>
        ) : (
          <span className="msg-chat-who" />
        )}
      </header>

      <div
        className="msg-chat-body"
        ref={scroller}
        onScroll={scroll.onScroll}
        data-thread
        aria-live="polite"
      >
        {messages.isPending ? (
          <Skeleton variant="line" count={4} label="Завантажуємо повідомлення…" />
        ) : null}
        {messages.isError ? (
          <ErrorState
            compact
            title="Повідомлення не завантажились"
            onRetry={() => void messages.refetch()}
          />
        ) : null}
        {messages.data && !messages.data.length && other ? (
          <div className="sp-empty">
            <Avatar name={other.alias} size="lg" appearance={other.appearance} />
            <strong>
              {other.alias}
              <UserBadge appearance={other.appearance} />
            </strong>
            <p>Це початок вашої розмови. Привітайся!</p>
          </div>
        ) : null}
        {messages.data?.length ? (
          <p className="msg-hint">
            Торкнися повідомлення — реакції й дії. Потягни праворуч — відповідь.
          </p>
        ) : null}
        {chatGroups.map((group, index) => {
          const first = group.items[0];
          const last = group.items.at(-1);
          if (!first || !last) return null;
          const heading = chatGroups[index - 1]?.day === group.day ? null : group.day;
          return (
            <Fragment key={first.id}>
              {heading ? <p className="msg-day">{heading}</p> : null}
              <div className={`msg-group ${group.mine ? 'is-mine' : ''}`}>
                {group.items.map((message) => (
                  <MessageItem
                    key={message.id}
                    message={message}
                    receipt
                    tabbable={message.id === lastId}
                    onEdit={() => {
                      startEditing(message);
                    }}
                    actions={{
                      edit: (body, done) => {
                        edit.mutate({ messageId: message.id, body }, { onSuccess: done });
                      },
                      react: (kind) => {
                        react.mutate({ messageId: message.id, kind });
                      },
                      remove: () => {
                        remove.mutate(message.id);
                      },
                      busy: edit.isPending || remove.isPending,
                    }}
                    onReply={() => {
                      setEditing(null);
                      setReplyTo(message);
                      field.current?.focus();
                    }}
                  />
                ))}
                <time dateTime={last.created_at}>{clock(last.created_at)}</time>
              </div>
            </Fragment>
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

      {edit.isError || react.isError || remove.isError ? (
        <p className="sp-composer-error msg-error" role="alert">
          Не вдалося. Спробуй ще раз.
        </p>
      ) : null}
      {send.isError ? (
        <p className="sp-composer-error msg-error" role="alert">
          Не вдалося надіслати. Спробуй ще раз.
        </p>
      ) : null}
      <ChatComposer
        field={field}
        editing={editing}
        onStopEditing={() => {
          setEditing(null);
        }}
        onSave={(body, done) => {
          if (editing) edit.mutate({ messageId: editing.id, body }, { onSuccess: done });
        }}
        onEditLast={() => {
          startEditing(messages.data?.findLast((message) => message.mine));
        }}
        answering={replyTo?.body}
        onStopAnswering={() => {
          setReplyTo(null);
        }}
        busy={send.isPending || edit.isPending}
        onSend={(body, done) => {
          send.mutate(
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

/** /messages lists conversations; /messages/:id opens one beside the list (or alone, on phones). */
export function MessagesPage() {
  const { id = '' } = useParams();
  useFullScreenChat(Boolean(id));
  return (
    <div className={`msg ${id ? 'has-chat' : ''}`}>
      <title>Повідомлення · Escapism</title>
      <ConversationList activeId={id} />
      {id ? (
        <ChatView key={id} id={id} />
      ) : (
        <div className="msg-placeholder">
          <MessageCircle aria-hidden="true" size={44} />
          <p>Обери розмову ліворуч або почни нову.</p>
        </div>
      )}
    </div>
  );
}
