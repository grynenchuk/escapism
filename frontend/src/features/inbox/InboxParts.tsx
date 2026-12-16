import { UserBadge } from '@/features/economy/Cosmetics';
import '@/features/social/social.css';
import './inbox-parts.css';

import { Bell, CheckCheck, Heart, type LucideIcon, MessageCircle, UserPlus } from 'lucide-react';
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';

import { Avatar } from '@/features/shell/AppShell';
import {
  type Conversation,
  groupNotifications,
  type NoteGroup,
  since,
  useConversations,
  useCounts,
  useNotifications,
  useReadNotifications,
} from '@/features/social/social';
import { smooth } from '@/shared/lib/smooth';

/*
 * Rows for notifications and conversations, shared by the top-bar popups and the full pages, and the
 * popups themselves. On phones the top-bar buttons open the full pages instead of a squeezed popup.
 */

export const KIND: Record<NoteGroup['kind'], { icon: LucideIcon; tone: string }> = {
  like: { icon: Heart, tone: 'hsl(350 65% 52%)' },
  reply: { icon: MessageCircle, tone: 'hsl(215 60% 50%)' },
  follow: { icon: UserPlus, tone: 'hsl(150 45% 38%)' },
};

function names(group: NoteGroup): ReactNode {
  const people = [...new Map(group.notes.map((note) => [note.actor.slug, note.actor])).values()];
  const first = people[0];
  if (!first) return null;
  const who = (
    <strong>
      {first.alias}
      <UserBadge appearance={first.appearance} size={14} />
    </strong>
  );
  if (people.length === 1) return who;
  const rest = people.length - 1;
  return (
    <>
      {who} та ще {rest} {rest === 1 ? 'людина' : rest < 5 ? 'людини' : 'людей'}
    </>
  );
}

function verbOf(group: NoteGroup): string {
  const single = new Set(group.notes.map((note) => note.actor.slug)).size === 1;
  if (group.kind === 'reply') return 'відповідає на твій коментар';
  if (group.kind === 'like') return single ? 'вподобує твій коментар' : 'вподобали твій коментар';
  return single ? 'стежить за тобою' : 'стежать за тобою';
}

/** Where a notification leads: the post it is about, or the person who followed. */
export function targetOf(group: NoteGroup): string {
  const first = group.notes[0];
  if (!first) return '/notifications';
  if (group.kind === 'follow') return `/authors/${first.actor.slug}`;
  return first.post_id ? `/posts/${first.post_id}` : '/notifications';
}

export function NoteGroupRow({ group, onOpen }: { group: NoteGroup; onOpen?: () => void }) {
  const read = useReadNotifications();
  const kind = KIND[group.kind];
  const Icon = kind.icon;
  const faces = [
    ...new Map(group.notes.map((note) => [note.actor.slug, note.actor])).values(),
  ].slice(0, 2);
  const snippet = group.notes[0]?.snippet;
  const workTitle = group.notes[0]?.work_title;
  return (
    <Link
      to={targetOf(group)}
      className={`sp-row ${group.read ? '' : 'is-unread'}`}
      style={{ '--tone': kind.tone } as CSSProperties}
      onClick={() => {
        if (!group.read) read.mutate(group.notes.map((note) => note.id));
        onOpen?.();
      }}
    >
      <span className={`sp-row-face ${faces.length > 1 ? 'is-stack' : ''}`}>
        {faces.map((face) => (
          <Avatar key={face.slug} name={face.alias} appearance={face.appearance} />
        ))}
        <span className="sp-row-kind">
          <Icon aria-hidden="true" size={11} strokeWidth={2.6} />
        </span>
      </span>
      <span className="sp-row-text">
        <span>
          {names(group)} {verbOf(group)}
          {workTitle ? <> до «{workTitle}»</> : null}
        </span>
        {snippet ? <small>«{snippet}»</small> : null}
      </span>
      <span className="sp-row-meta">
        <time dateTime={group.latest}>{since(group.latest)}</time>
        {group.read ? null : <span className="sp-dot" aria-label="Непрочитане" />}
      </span>
    </Link>
  );
}

export function ConversationRow({
  chat,
  active = false,
  onOpen,
}: {
  chat: Conversation;
  active?: boolean;
  onOpen?: () => void;
}) {
  return (
    <Link
      to={`/messages/${chat.id}`}
      className={`sp-row ${active ? 'is-active' : ''} ${chat.unread ? 'is-unread' : ''}`}
      aria-current={active ? 'page' : undefined}
      onClick={onOpen}
    >
      <span className="sp-row-face">
        <Avatar name={chat.with.alias} appearance={chat.with.appearance} />
      </span>
      <span className="sp-row-text">
        <strong>
          {chat.with.alias}
          <UserBadge appearance={chat.with.appearance} size={14} />
        </strong>
        <small>
          {chat.last_mine ? 'Ти: ' : ''}
          {chat.last_message ?? 'Розмова без повідомлень'}
        </small>
      </span>
      <span className="sp-row-meta">
        {chat.last_message_at ? (
          <time dateTime={chat.last_message_at}>{since(chat.last_message_at)}</time>
        ) : null}
        {chat.unread ? (
          <span className="sp-count">{chat.unread > 99 ? '99+' : chat.unread}</span>
        ) : null}
      </span>
    </Link>
  );
}

const PHONE = '(max-width: 47.99rem)';

/** A dropdown under a top-bar button on wide screens; on phones the button opens the full page. */
function Popover({
  icon: Icon,
  label,
  count,
  page,
  children,
}: {
  icon: LucideIcon;
  label: string;
  count: number;
  page: string;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [seenPath, setSeenPath] = useState(pathname);
  if (seenPath !== pathname) {
    setSeenPath(pathname);
    setOpen(false);
  }
  useEffect(() => {
    if (!open) return;
    const away = (event: MouseEvent) => {
      if (!box.current?.contains(event.target as Node))
        smooth(() => {
          setOpen(false);
        });
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape')
        smooth(() => {
          setOpen(false);
        });
    };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
  const close = () => {
    smooth(() => {
      setOpen(false);
    });
  };
  const onPage = pathname === page || pathname.startsWith(`${page}/`);
  return (
    <div className="ib-pop-wrap" ref={box}>
      <button
        type="button"
        className={`shell-icon-button ib-trigger ${open || onPage ? 'is-open' : ''}`}
        aria-label={count ? `${label}: ${String(count)} нових` : label}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          if (window.matchMedia(PHONE).matches || onPage) void navigate(page);
          else
            smooth(() => {
              setOpen(!open);
            });
        }}
      >
        <Icon aria-hidden="true" size={20} />
        {count ? <span className="ib-badge">{count > 9 ? '9+' : count}</span> : null}
      </button>
      {open ? (
        <div className="ib-pop" role="dialog" aria-label={label}>
          {children(close)}
        </div>
      ) : null}
    </div>
  );
}

export function NotificationsPopover() {
  const counts = useCounts();
  return (
    <Popover icon={Bell} label="Сповіщення" count={counts.notifications} page="/notifications">
      {(close) => <NotificationsPanel close={close} />}
    </Popover>
  );
}

function NotificationsPanel({ close }: { close: () => void }) {
  const notes = useNotifications();
  const read = useReadNotifications();
  const groups = groupNotifications(notes.data ?? []).slice(0, 12);
  const unread = groups.some((group) => !group.read);
  return (
    <>
      <header className="ib-pop-head">
        <h2>Сповіщення</h2>
        <button
          type="button"
          disabled={!unread}
          onClick={() => {
            read.mutate(undefined);
          }}
        >
          <CheckCheck aria-hidden="true" size={15} /> Прочитати всі
        </button>
      </header>
      <div className="ib-pop-list">
        {notes.isPending ? <p className="sp-empty">Завантажуємо…</p> : null}
        {notes.data && !groups.length ? (
          <div className="sp-empty">
            <Bell aria-hidden="true" size={32} />
            <p>Тут з’являться вподобання, відповіді й нові підписники.</p>
          </div>
        ) : null}
        {groups.map((group) => (
          <NoteGroupRow key={group.key} group={group} onOpen={close} />
        ))}
      </div>
      <footer className="ib-pop-foot">
        <span />
        <Link to="/notifications" onClick={close}>
          Усі сповіщення
        </Link>
      </footer>
    </>
  );
}

export function MessagesPopover() {
  const counts = useCounts();
  return (
    <Popover icon={MessageCircle} label="Повідомлення" count={counts.messages} page="/messages">
      {(close) => <MessagesPanel close={close} />}
    </Popover>
  );
}

function MessagesPanel({ close }: { close: () => void }) {
  const chats = useConversations();
  return (
    <>
      <header className="ib-pop-head">
        <h2>Повідомлення</h2>
      </header>
      <div className="ib-pop-list">
        {chats.isPending ? <p className="sp-empty">Завантажуємо…</p> : null}
        {chats.data && !chats.data.length ? (
          <div className="sp-empty">
            <MessageCircle aria-hidden="true" size={32} />
            <p>Напиши комусь зі сторінки автора — розмова з’явиться тут.</p>
          </div>
        ) : null}
        {chats.data?.slice(0, 8).map((chat) => (
          <ConversationRow key={chat.id} chat={chat} onOpen={close} />
        ))}
      </div>
      <footer className="ib-pop-foot">
        <span />
        <Link to="/messages" onClick={close}>
          Усі повідомлення
        </Link>
      </footer>
    </>
  );
}
