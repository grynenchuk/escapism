import { UserBadge } from '@/features/economy/Cosmetics';
import '@/features/social/social.css';
import './inbox.css';

import { useQuery } from '@tanstack/react-query';
import {
  ArrowDown,
  ArrowLeft,
  Bell,
  CheckCheck,
  Hash,
  MessageCircle,
  Pencil,
  Plus,
  Settings2,
  Trash2,
  Users,
} from 'lucide-react';
import { type CSSProperties, Fragment, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router';

import { useChatUnread } from '@/features/chat/chat';
import { type GroupChat, useGroupChats } from '@/features/communities/chat';
import { GroupChatPane } from '@/features/communities/GroupChat';
import { GroupEntry } from '@/features/communities/GroupTopics';
import { ConversationRow, KIND, NoteRow } from '@/features/inbox/InboxParts';
import { useMe } from '@/features/auth/session';
import { attachedName } from '@/features/inbox/Attachment';
import { ChatComposer } from '@/features/inbox/ChatComposer';
import { FolderEditor } from '@/features/inbox/FolderEditor';
import { type Folder, MOST_FOLDERS, useFolders } from '@/features/inbox/folders';
import { HiddenNote } from '@/features/inbox/HiddenNote';
import { useHiding, withoutHidden } from '@/features/inbox/hidden';
import { MessageItem } from '@/features/inbox/MessageItem';
import { drawn, quoteOf } from '@/features/inbox/messages';
import { UnreadLine } from '@/features/inbox/UnreadLine';
import { useChatScroll } from '@/features/inbox/useChatScroll';
import { useUnread } from '@/features/inbox/useUnread';
import { Avatar } from '@/features/shell/AppShell';
import {
  type ChatMessage,
  type Conversation,
  clock,
  dayLabel,
  useConversation,
  useConversations,
  useMessages,
  useNotificationKinds,
  useNotifications,
  useOpenConversation,
  useReadConversation,
  useReadNotifications,
  useSendMessage,
  useDeleteConversation,
  useConversationChanges,
  type Notification,
  useCounts,
} from '@/features/social/social';
import type { RichFieldElement } from '@/shared/components/RichField';
import { MoreOnScroll } from '@/shared/components/MoreOnScroll';
import { api, unwrap } from '@/shared/api/client';
import { ErrorState } from '@/shared/components/ErrorState';
import { SearchField } from '@/shared/components/SearchField';
import { Skeleton } from '@/shared/components/Loader';
import { searchTerm } from '@/shared/lib/search';
import { useBack } from '@/shared/lib/useBack';
import { useFullScreenChat } from '@/shared/lib/useFullScreenChat';
import { Masthead } from '@/shared/components/Masthead';
import { askConfirm } from '@/shared/popups/popups';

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
  repost: 'Поширення',
  save: 'На полиці',
  message_reaction: 'Реакції на повідомлення',
  reply: 'Відповіді',
  work_comment: 'Коментарі до творів',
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
  request_new: 'Нові заявки',
  request_approved: 'Погоджено',
  request_rejected: 'Відхилено',
  member_removed: 'Прибрано з участі',
  invite_accepted: 'Прийняті запрошення',
  invite_declined: 'Відхилені запрошення',
  role_changed: 'Ролі',
  honour_granted: 'Відзнаки',
  honour_revoked: 'Відкликані відзнаки',
  moderation: 'Модерація',
  moderation_lifted: 'Зняті обмеження',
  sparks_adjusted: 'Іскри',
  auction_won: 'Аукціон',
  complaint_decided: 'Скарги',
  suggestion_answered: 'Пропозиції',
  editorial_new: 'Твори для редакції',
  editorial_note: 'Помітки редакції',
  editorial_proposal: 'Варіанти редакції',
  system_alert: 'Сервер',
  user_registered: 'Нові користувачі',
  story_like: 'Вподобання історій',
  story_comment: 'Коментарі до історій',
  story_reply: 'Відповіді під історіями',
};

export function NotificationsPage() {
  const read = useReadNotifications();
  // Filters live in the address, so coming back from a post or a profile finds them as they were.
  const [params, setParams] = useSearchParams();
  const onlyUnread = params.get('unread') === '1';
  const asked = params.get('kind');
  const kind = asked && asked in KIND_LABELS ? (asked as Kind) : null;
  const notes = useNotifications(onlyUnread, kind);
  // Of the whole list: what part of it is shown or loaded does not change them.
  const counts = new Map(useNotificationKinds().data?.map((row) => [row.kind, row.count]));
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
  // While another choice loads, what is already here of it.
  const waiting = notes.isPlaceholderData;
  const shown = waiting
    ? all.filter((note) => (!kind || note.kind === kind) && !(onlyUnread && note.read))
    : all;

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
                  to="/account?tab=notifications"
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

          {notes.isPending || (waiting && !shown.length) ? (
            <Skeleton variant="row" count={6} label="Завантажуємо сповіщення…" />
          ) : null}
          {notes.isError ? (
            <ErrorState
              compact
              title="Сповіщення не завантажились"
              onRetry={() => void notes.refetch()}
            />
          ) : null}
          {notes.data && !waiting && !shown.length ? (
            <div className="sp-empty">
              <Bell aria-hidden="true" size={40} />
              <strong>{onlyUnread || kind ? 'Тут порожньо' : 'Поки що тихо'}</strong>
              <p>
                {onlyUnread || kind
                  ? 'Під цей вибір подій немає.'
                  : 'Коли хтось вподобає твій коментар, відповість на нього чи дружитиме з тобою, ти побачиш це тут.'}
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
          {notes.hasNextPage && !waiting ? (
            <MoreOnScroll
              busy={notes.isFetchingNextPage}
              failed={notes.isFetchNextPageError}
              onMore={notes.fetchNextPage}
            />
          ) : null}
        </section>

        <aside className="nt-aside" aria-label="Огляд подій">
          <h2 className="nt-aside-title">За типом</h2>
          <div className="nt-kinds" role="group" aria-label="Показати тип подій">
            {(Object.keys(KIND_LABELS) as Kind[]).map((id) => {
              const Icon = KIND[id].icon;
              const count = counts.get(id) ?? 0;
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

/** `all`, `people`, `groups`, or the id of a folder. */
type Filter = string;
const FILTERS: [Filter, string][] = [
  ['all', 'Усі'],
  ['people', 'Особисті'],
  ['groups', 'Спільноти'],
];
const FILTER_KEY = 'escapism:messages-filter';

/** The chosen tab is kept for the visit, so coming back from a chat finds the list as it was. */
function useFilter(): [Filter, (next: Filter) => void] {
  const [filter, set] = useState<Filter>(() => {
    const saved = sessionStorage.getItem(FILTER_KEY);
    return saved ?? 'all';
  });
  return [
    filter,
    (next) => {
      sessionStorage.setItem(FILTER_KEY, next);
      set(next);
    },
  ];
}

type Entry =
  | { kind: 'person'; key: string; at: number; chat: Conversation }
  | { kind: 'group'; key: string; at: number; chat: GroupChat };

const when = (value: string | null) => (value ? Date.parse(value) : 0);

/** One list for everything: people one writes to and the chats of one's communities, the freshest first. */
const GENERAL_CHAT = 'Загальний чат';

/** The chat everyone is in, above one's own conversations: on a phone this is the way to it. */
function GeneralChatRow() {
  const unread = useChatUnread();
  return (
    <Link to="/chat" className={`sp-row ${unread ? 'is-unread' : ''}`}>
      <span className="sp-row-face">
        <span className="sp-row-system">
          <Hash aria-hidden="true" size={20} />
        </span>
      </span>
      <span className="sp-row-text">
        <strong>
          <span className="sp-row-name">{GENERAL_CHAT}</span>
        </strong>
        <small>Розмова для всіх</small>
      </span>
      {unread ? (
        <span className="sp-row-meta">
          <span className="sp-count">{unread > 99 ? '99+' : unread}</span>
        </span>
      ) : null}
    </Link>
  );
}

function ConversationList({
  activeId,
  activeGroup,
  activeTopic,
}: {
  activeId: string;
  activeGroup: string;
  activeTopic: string;
}) {
  const chats = useConversations();
  const groups = useGroupChats();
  const open = useOpenConversation();
  const navigate = useNavigate();
  const [term, setTerm] = useState('');
  const [chosen, setFilter] = useFilter();
  const [folders, saveFolders] = useFolders(useMe().data?.slug ?? '');
  // The folder being made (`new`) or changed (its id).
  const [editing, setEditing] = useState<string | null>(null);
  // A folder that has been removed leaves the list on «Усі».
  const folder = folders.find((item) => item.id === chosen);
  const filter = folder || FILTERS.some(([id]) => id === chosen) ? chosen : 'all';
  const text = searchTerm(term.trim().replace(/^@/, '')).toLowerCase();
  const people = useQuery({
    queryKey: ['people', text],
    queryFn: () => unwrap(api.GET('/api/v1/people', { params: { query: { q: text } } })),
    enabled: text !== '' && filter !== 'groups',
  });

  const entries: Entry[] = [
    ...(filter === 'groups' ? [] : (chats.data ?? [])).map((chat): Entry => ({
      kind: 'person',
      key: `p:${chat.id}`,
      at: when(chat.last_message_at),
      chat,
    })),
    ...(filter === 'people' ? [] : (groups.data ?? [])).map((chat): Entry => ({
      kind: 'group',
      key: `c:${chat.slug}`,
      at: when(chat.last_message_at),
      chat,
    })),
  ]
    .filter((entry) => !folder || folder.chats.includes(entry.key))
    .filter((entry) =>
      (entry.kind === 'person'
        ? `${entry.chat.with.alias} ${entry.chat.with.slug}`
        : entry.chat.name
      )
        .toLowerCase()
        .includes(text),
    )
    .sort((a, b) => b.at - a.at);

  const loading = chats.isPending || groups.isPending;
  const known = new Set(chats.data?.map((chat) => chat.with.slug));
  const strangers =
    filter === 'groups' || folder || loading
      ? []
      : (people.data ?? []).filter((person) => !known.has(person.slug)).slice(0, 6);
  const unreadPeople = (chats.data ?? []).reduce((sum, chat) => sum + chat.unread, 0);
  const unreadGroups = (groups.data ?? []).reduce((sum, chat) => sum + chat.unread, 0);
  const nothing = !chats.data?.length && !groups.data?.length;
  const unreadIn = (item: Folder) =>
    (chats.data ?? []).reduce(
      (sum, chat) => sum + (item.chats.includes(`p:${chat.id}`) ? chat.unread : 0),
      0,
    ) +
    (groups.data ?? []).reduce(
      (sum, chat) => sum + (item.chats.includes(`c:${chat.slug}`) ? chat.unread : 0),
      0,
    );
  const tabs = [
    ...FILTERS.map(([id, label]) => ({
      id,
      label,
      count: id === 'people' ? unreadPeople : id === 'groups' ? unreadGroups : 0,
    })),
    ...folders.map((item) => ({ id: item.id, label: item.name, count: unreadIn(item) })),
  ];
  const choices = [
    ...(groups.data ?? []).map((chat) => ({
      key: `c:${chat.slug}`,
      name: chat.name,
      group: true,
    })),
    ...(chats.data ?? []).map((chat) => ({
      key: `p:${chat.id}`,
      name: chat.with.alias,
      group: false,
    })),
  ];
  const changed = folders.find((item) => item.id === editing) ?? null;

  return (
    <aside className="msg-list" aria-label="Розмови">
      <div className="msg-list-head">
        <h1 className="sp-page-title">Повідомлення</h1>
        <SearchField
          label="Пошук розмов, спільнот і людей"
          placeholder="Пошук або нова розмова"
          value={term}
          onChange={setTerm}
        />
        <div className="sp-tabs msg-tabs" role="tablist" aria-label="Які розмови показувати">
          {tabs.map(({ id, label, count }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={filter === id}
              onClick={() => {
                setEditing(null);
                setFilter(id);
              }}
            >
              {label}
              {count ? <span className="nt-tab-count">{count > 99 ? '99+' : count}</span> : null}
            </button>
          ))}
          {folders.length < MOST_FOLDERS ? (
            <button
              type="button"
              className="msg-folder-add"
              aria-label="Нова тека"
              title="Нова тека"
              onClick={() => {
                setEditing('new');
              }}
            >
              <Plus aria-hidden="true" size={18} />
            </button>
          ) : null}
        </div>
      </div>
      <div className="msg-list-body">
        {editing ? (
          <FolderEditor
            key={editing}
            folder={changed}
            choices={choices}
            onCancel={() => {
              setEditing(null);
            }}
            onSave={(name, picked) => {
              const id = changed?.id ?? `folder-${String(Date.now())}`;
              const next = { id, name, chats: picked };
              saveFolders(
                changed
                  ? folders.map((item) => (item.id === id ? next : item))
                  : [...folders, next],
              );
              setFilter(id);
              setEditing(null);
            }}
            onRemove={
              changed
                ? () => {
                    void askConfirm({
                      title: `Видалити теку «${changed.name}»?`,
                      message: 'Чати залишаться.',
                      confirmLabel: 'Видалити',
                      danger: true,
                    }).then((yes) => {
                      if (!yes) return;
                      saveFolders(folders.filter((item) => item.id !== changed.id));
                      setFilter('all');
                      setEditing(null);
                    });
                  }
                : undefined
            }
          />
        ) : null}
        {folder && !editing ? (
          <button
            type="button"
            className="msg-folder-edit"
            onClick={() => {
              setEditing(folder.id);
            }}
          >
            <Pencil aria-hidden="true" size={14} /> Змінити теку
          </button>
        ) : null}
        {filter === 'all' && !editing && GENERAL_CHAT.toLowerCase().includes(text) ? (
          <GeneralChatRow />
        ) : null}
        {loading ? <Skeleton variant="row" count={5} label="Завантажуємо розмови…" /> : null}
        {chats.isError && filter !== 'groups' ? (
          <ErrorState
            compact
            title="Розмови не завантажились"
            onRetry={() => void chats.refetch()}
          />
        ) : null}
        {/* People and communities come apart; the list is shown once it is whole and in order. */}
        {(editing || loading ? [] : entries).map((entry) =>
          entry.kind === 'person' ? (
            <ConversationRow
              key={entry.key}
              chat={entry.chat}
              active={entry.chat.id === activeId}
            />
          ) : (
            <GroupEntry
              key={entry.key}
              chat={entry.chat}
              active={entry.chat.slug === activeGroup}
              topicId={activeTopic}
            />
          ),
        )}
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
        {text.length === 1 && !entries.length ? (
          <p className="sp-empty">Напиши щонайменше дві літери.</p>
        ) : null}
        {!loading && nothing && !text ? (
          <div className="sp-empty">
            <MessageCircle aria-hidden="true" size={40} />
            <strong>Ще немає розмов</strong>
            <p>
              Знайди людину в пошуку вище або натисни «Написати» на сторінці автора. Чати спільнот,
              до яких ти долучишся, зʼявляться тут самі.
            </p>
          </div>
        ) : null}
        {!editing && !loading && !nothing && !text && !entries.length ? (
          <div className="sp-empty">
            <Users aria-hidden="true" size={36} />
            <strong>{filter === 'groups' ? 'Ти ще не в спільнотах' : 'Тут порожньо'}</strong>
            {filter === 'groups' ? (
              <Link to="/community" className="sp-button is-quiet">
                Знайти спільноту
              </Link>
            ) : null}
          </div>
        ) : null}
        {text.length >= 2 && people.data && !entries.length && !strangers.length ? (
          <p className="sp-empty">Нікого не знайдено.</p>
        ) : null}
      </div>
    </aside>
  );
}

/** Messages in a row from the same person within five minutes share one group and one time stamp. */
function groupsOf(messages: ChatMessage[], firstNew: string | undefined) {
  const out: { day: string; mine: boolean; items: ChatMessage[] }[] = [];
  for (const message of messages) {
    const day = dayLabel(message.created_at);
    const last = out.at(-1);
    const lastItem = last?.items.at(-1);
    const close =
      last &&
      lastItem &&
      message.id !== firstNew &&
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
  const hiding = useHiding();
  const list = withoutHidden(messages.data ?? [], hiding.gone);
  const { send, outgoing } = useSendMessage(id);
  const unread = useUnread(
    id,
    list,
    // Never opened before: all of it is new.
    head.data ? (head.data.read_until ?? new Date(0).toISOString()) : undefined,
    messages.isFetchedAfterMount,
  );
  const { settled } = unread;
  const chatGroups = groupsOf([...list, ...outgoing.map(drawn)], unread.first);
  const markRead = useReadConversation();
  const { edit, react, remove, failed } = useConversationChanges(id);
  const erase = useDeleteConversation();
  const navigate = useNavigate();
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const field = useRef<RichFieldElement>(null);
  const [editing, setEditing] = useState<ChatMessage | null>(null);
  const lastId = messages.data?.at(-1)?.id;
  const scroll = useChatScroll(
    scroller,
    outgoing.at(-1)?.id ?? lastId,
    outgoing.length > 0 || (messages.data?.at(-1)?.mine ?? false),
    unread.first,
    settled,
  );
  const quote = () =>
    replyTo
      ? quoteOf(
          replyTo,
          replyTo.body || (replyTo.attachment ? attachedName(replyTo.attachment) : ''),
        )
      : undefined;
  const startEditing = (message: ChatMessage | undefined) => {
    if (!message) return;
    setReplyTo(null);
    setEditing(message);
  };

  // A new message in an open conversation is a read one.
  const { mutate: read } = markRead;
  useEffect(() => {
    if (lastId && settled) read(id);
  }, [id, lastId, settled, read]);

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
        {other && messages.data?.length ? (
          <button
            type="button"
            className="sp-action msg-erase"
            aria-label="Видалити листування"
            title="Видалити листування"
            disabled={erase.isPending}
            onClick={() => {
              void askConfirm({
                title: 'Видалити листування?',
                message: `Усі повідомлення зникнуть у тебе назавжди. ${other.alias} і далі бачитиме їх у себе.`,
                confirmLabel: 'Видалити',
                danger: true,
              }).then((yes) => {
                if (!yes) return;
                erase.mutate(id, {
                  onSuccess: () => void navigate('/messages', { replace: true }),
                });
              });
            }}
          >
            <Trash2 aria-hidden="true" size={19} />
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
        {messages.isPending ? (
          <Skeleton variant="chat" count={5} label="Завантажуємо повідомлення…" />
        ) : null}
        {messages.isError ? (
          <ErrorState
            compact
            title="Повідомлення не завантажились"
            onRetry={() => void messages.refetch()}
          />
        ) : null}
        {messages.data && !messages.data.length && !outgoing.length && other ? (
          <div className="sp-empty">
            <Avatar name={other.alias} size="lg" appearance={other.appearance} />
            <strong>
              {other.alias}
              <UserBadge appearance={other.appearance} />
            </strong>
            <p>Це початок вашої розмови. Привітайся!</p>
          </div>
        ) : null}
        {list.length ? (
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
              {first.id === unread.first ? <UnreadLine total={unread.ids.length} /> : null}
              <div className={`msg-group ${group.mine ? 'is-mine' : ''}`}>
                {group.items.map((message) => (
                  <MessageItem
                    key={message.id}
                    message={message}
                    receipt
                    fresh={unread.ids.includes(message.id)}
                    outgoing={outgoing.find((item) => item.id === message.id)}
                    tabbable={message.id === lastId}
                    onEdit={() => {
                      startEditing(message);
                    }}
                    actions={{
                      edit: (body, done) => {
                        edit.mutate({ id: message.id, body }, { onSuccess: done });
                      },
                      react: (kind) => {
                        react.mutate({ id: message.id, kind });
                      },
                      remove: () => {
                        remove.mutate(message.id);
                      },
                      busy: edit.isPending || remove.isPending,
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

      {failed || erase.isError ? (
        <p className="sp-composer-error msg-error" role="alert">
          Не вдалося. Спробуй ще раз.
        </p>
      ) : null}
      <HiddenNote onUndo={hiding.undo} />
      <ChatComposer
        field={field}
        editing={editing}
        onStopEditing={() => {
          setEditing(null);
        }}
        onSave={(body, done) => {
          if (editing) edit.mutate({ id: editing.id, body }, { onSuccess: done });
        }}
        onEditLast={() => {
          startEditing(list.findLast((message) => message.mine && message.body));
        }}
        answering={
          replyTo?.attachment && !replyTo.body ? attachedName(replyTo.attachment) : replyTo?.body
        }
        onStopAnswering={() => {
          setReplyTo(null);
        }}
        busy={edit.isPending}
        onSend={(body, done) => {
          send({ body, quote: quote() });
          setReplyTo(null);
          done();
        }}
        onSendFile={(file, body, about, done) => {
          send({ body, file, ...about, quote: quote() });
          setReplyTo(null);
          done();
        }}
      />
    </section>
  );
}

/** /messages lists every chat; /messages/:id and /messages/c/:slug open one beside the list (or alone, on phones). */
export function MessagesPage() {
  const { id = '', slug = '', topic = '' } = useParams();
  useFullScreenChat(Boolean(id || slug));
  return (
    <div className={`msg ${id || slug ? 'has-chat' : ''}`}>
      <title>Повідомлення · Escapism</title>
      <ConversationList activeId={id} activeGroup={slug} activeTopic={topic} />
      {slug ? (
        <GroupChatPane key={slug} slug={slug} topicId={topic} />
      ) : id ? (
        <ChatView key={id} id={id} />
      ) : (
        <div className="msg-placeholder">
          <MessageCircle aria-hidden="true" size={44} />
          <p>Обери розмову або чат спільноти ліворуч, або почни нову.</p>
        </div>
      )}
    </div>
  );
}

/** The chat of a community used to have a page of its own. */
export function CommunityChatRedirect() {
  const { slug = '', topic } = useParams();
  return <Navigate replace to={`/messages/c/${slug}${topic ? `/${topic}` : ''}`} />;
}
