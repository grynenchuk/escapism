import './inbox-parts.css';

import {
  AtSign,
  Bell,
  BookOpen,
  CheckCheck,
  Heart,
  type LucideIcon,
  MessageCircle,
  Settings,
  Sparkles,
  UserPlus,
  UsersRound,
} from 'lucide-react';
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation } from 'react-router';

import { Avatar } from '@/features/shell/AppShell';

import {
  ago,
  type Chat,
  CHATS,
  markRead,
  type Note,
  type NoteKind,
  NOTES,
  useInbox,
} from './inbox';

export const KIND: Record<NoteKind, { icon: LucideIcon; tone: string; label: string }> = {
  like: { icon: Heart, tone: 'hsl(350 70% 52%)', label: 'Вподобання' },
  comment: { icon: MessageCircle, tone: 'hsl(215 65% 52%)', label: 'Коментарі' },
  follow: { icon: UserPlus, tone: 'hsl(150 50% 40%)', label: 'Підписки' },
  mention: { icon: AtSign, tone: 'hsl(265 55% 55%)', label: 'Згадки' },
  work: { icon: BookOpen, tone: 'hsl(32 80% 48%)', label: 'Нові твори' },
  community: { icon: UsersRound, tone: 'hsl(185 60% 38%)', label: 'Спільноти' },
  system: { icon: Sparkles, tone: 'var(--margin)', label: 'Escapism' },
};

export function NoteRow({
  note,
  read,
  onOpen,
}: {
  note: Note;
  read: boolean;
  onOpen?: () => void;
}) {
  const kind = KIND[note.kind];
  const Icon = kind.icon;
  return (
    <Link
      to={note.to}
      className={`ib-note ${read ? '' : 'is-unread'}`}
      style={{ '--tone': kind.tone } as CSSProperties}
      onClick={() => {
        markRead(note.id);
        onOpen?.();
      }}
    >
      <span className="ib-note-face">
        <Avatar name={note.who} />
        <span className="ib-note-kind">
          <Icon aria-hidden="true" size={11} strokeWidth={2.6} />
        </span>
      </span>
      <span className="ib-note-text">
        <span>
          <strong>{note.who}</strong> {note.text} {note.target ? <em>{note.target}</em> : null}
        </span>
        <small>{ago(note.ago)} тому</small>
      </span>
      {read ? null : <span className="ib-unread-dot" aria-label="Непрочитане" />}
    </Link>
  );
}

export function ChatRow({
  chat,
  unread,
  active,
  onOpen,
}: {
  chat: Chat;
  unread: number;
  active?: boolean;
  onOpen?: () => void;
}) {
  return (
    <Link
      to={`/messages?chat=${chat.id}`}
      className={`ib-chat ${active ? 'is-active' : ''} ${unread ? 'is-unread' : ''}`}
      onClick={() => {
        markRead(`chat:${chat.id}`);
        onOpen?.();
      }}
    >
      {chat.group ? (
        <span className="ib-group">
          <UsersRound aria-hidden="true" size={18} />
        </span>
      ) : (
        <span className="ib-online">
          <Avatar name={chat.name} />
        </span>
      )}
      <span className="ib-chat-text">
        <strong>{chat.name}</strong>
        <small>{chat.last}</small>
      </span>
      <span className="ib-chat-meta">
        <time>{ago(chat.ago)}</time>
        {unread ? <span className="ib-count">{unread}</span> : null}
      </span>
    </Link>
  );
}

/** A dropdown under a top-bar button; a sheet from the bottom on phones. */
function Popover({
  icon: Icon,
  label,
  count,
  children,
}: {
  icon: LucideIcon;
  label: string;
  count: number;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const { pathname } = useLocation();
  // Leaving the page closes the popup; adjusted during render rather than in an effect.
  const [seenPath, setSeenPath] = useState(pathname);
  if (seenPath !== pathname) {
    setSeenPath(pathname);
    setOpen(false);
  }
  useEffect(() => {
    if (!open) return;
    const away = (event: MouseEvent) => {
      const target = event.target as Node;
      if (!box.current?.contains(target) && !sheet.current?.contains(target)) setOpen(false);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
  const close = () => {
    setOpen(false);
  };
  return (
    <div className="ib-pop-wrap" ref={box}>
      <button
        type="button"
        className={`shell-icon-button ib-trigger ${open ? 'is-open' : ''}`}
        aria-label={count ? `${label}: ${String(count)} нових` : label}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
        }}
      >
        <Icon aria-hidden="true" size={20} />
        {count ? (
          <span className="ib-badge" key={count}>
            {count > 9 ? '9+' : count}
          </span>
        ) : null}
      </button>
      {/* Rendered in the body: the top bar's stacking context would put the sheet under the bottom tab bar. */}
      {open
        ? createPortal(
            <>
              <button type="button" className="ib-scrim" aria-label="Закрити" onClick={close} />
              <div ref={sheet} className="ib-pop" role="dialog" aria-label={label}>
                {children(close)}
              </div>
            </>,
            document.body,
          )
        : null}
    </div>
  );
}

export function NotificationsPopover() {
  const inbox = useInbox();
  return (
    <Popover icon={Bell} label="Сповіщення" count={inbox.unreadNotes}>
      {(close) => (
        <>
          <header className="ib-pop-head">
            <h2>Сповіщення</h2>
            <button
              type="button"
              disabled={!inbox.unreadNotes}
              onClick={() => {
                markRead(...NOTES.map((note) => note.id));
              }}
            >
              <CheckCheck aria-hidden="true" size={15} /> Прочитати всі
            </button>
            <Link
              to="/notifications?settings=1"
              aria-label="Налаштування сповіщень"
              className="ib-pop-gear"
              onClick={close}
            >
              <Settings aria-hidden="true" size={16} />
            </Link>
          </header>
          <div className="ib-pop-list">
            {NOTES.map((note) => (
              <NoteRow key={note.id} note={note} read={inbox.isNoteRead(note)} onOpen={close} />
            ))}
          </div>
          <footer className="ib-pop-foot">
            <span className="ib-sample">Приклади · справжні сповіщення незабаром</span>
            <Link to="/notifications" onClick={close}>
              Усі сповіщення
            </Link>
          </footer>
        </>
      )}
    </Popover>
  );
}

export function MessagesPopover() {
  const inbox = useInbox();
  return (
    <Popover icon={MessageCircle} label="Повідомлення" count={inbox.unreadChats}>
      {(close) => (
        <>
          <header className="ib-pop-head">
            <h2>Повідомлення</h2>
            <button
              type="button"
              disabled={!inbox.unreadChats}
              onClick={() => {
                markRead(...CHATS.map((chat) => `chat:${chat.id}`));
              }}
            >
              <CheckCheck aria-hidden="true" size={15} /> Прочитати всі
            </button>
          </header>
          <div className="ib-pop-list">
            {CHATS.map((chat) => (
              <ChatRow key={chat.id} chat={chat} unread={inbox.chatUnread(chat)} onOpen={close} />
            ))}
          </div>
          <footer className="ib-pop-foot">
            <span className="ib-sample">Приклади · чати незабаром</span>
            <Link to="/messages" onClick={close}>
              Усі повідомлення
            </Link>
          </footer>
        </>
      )}
    </Popover>
  );
}
