import { UserBadge } from '@/features/economy/Cosmetics';
import '@/features/social/social.css';
import './inbox-parts.css';

import {
  AtSign,
  Award,
  Bell,
  Bookmark,
  CalendarDays,
  CheckCheck,
  CircleCheck,
  CircleX,
  Eye,
  Feather,
  EyeOff,
  Flag,
  Gavel,
  Heart,
  Inbox,
  Lightbulb,
  type LucideIcon,
  MessageCircle,
  Repeat2,
  Server,
  Shield,
  Sparkles,
  Swords,
  Trophy,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react';
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';

import { type GroupChat, useGroupChats } from '@/features/communities/chat';
import { Avatar } from '@/features/shell/AppShell';
import {
  type Conversation,
  type Notification,
  since,
  useConversations,
  useCounts,
  useNotifications,
  useReadNotifications,
} from '@/features/social/social';
import { smooth } from '@/shared/lib/smooth';
import { plain } from '@/shared/lib/rich';

import { inLine } from './postLink';
import { REACTIONS } from './reactions';

/*
 * Rows for notifications and conversations, shared by the top-bar popups and the full pages, and the
 * popups themselves. On phones the top-bar buttons open the full pages instead of a squeezed popup.
 */

type Kind = Notification['kind'];

export const KIND: Record<Kind, { icon: LucideIcon; tone: string }> = {
  like: { icon: Heart, tone: 'hsl(350 65% 52%)' },
  repost: { icon: Repeat2, tone: 'hsl(150 45% 38%)' },
  save: { icon: Bookmark, tone: 'hsl(35 70% 42%)' },
  message_reaction: { icon: Heart, tone: 'hsl(350 65% 52%)' },
  reply: { icon: MessageCircle, tone: 'hsl(215 60% 50%)' },
  work_comment: { icon: MessageCircle, tone: 'hsl(215 60% 50%)' },
  follow: { icon: UserPlus, tone: 'hsl(150 45% 38%)' },
  mention: { icon: AtSign, tone: 'hsl(215 60% 50%)' },
  community_invite: { icon: Users, tone: 'hsl(150 45% 38%)' },
  event_invite: { icon: CalendarDays, tone: 'hsl(265 45% 52%)' },
  team_invite: { icon: Users, tone: 'hsl(265 45% 52%)' },
  event_changed: { icon: CalendarDays, tone: 'hsl(35 70% 42%)' },
  event_cancelled: { icon: CalendarDays, tone: 'hsl(350 65% 52%)' },
  contest_results: { icon: Trophy, tone: 'hsl(35 70% 42%)' },
  contest_published: { icon: Trophy, tone: 'hsl(215 60% 50%)' },
  contest_closing: { icon: Trophy, tone: 'hsl(350 65% 52%)' },
  contest_joined: { icon: Trophy, tone: 'hsl(150 45% 38%)' },
  contest_full: { icon: Users, tone: 'hsl(35 70% 42%)' },
  contest_changed: { icon: Trophy, tone: 'hsl(35 70% 42%)' },
  contest_cancelled: { icon: Trophy, tone: 'hsl(350 65% 52%)' },
  contest_judge_invite: { icon: Users, tone: 'hsl(265 45% 52%)' },
  contest_judging: { icon: Trophy, tone: 'hsl(265 45% 52%)' },
  duel_challenge: { icon: Swords, tone: 'hsl(350 65% 52%)' },
  duel_update: { icon: Swords, tone: 'hsl(35 70% 42%)' },
  request_new: { icon: Inbox, tone: 'hsl(215 60% 50%)' },
  request_approved: { icon: CircleCheck, tone: 'hsl(150 45% 38%)' },
  request_rejected: { icon: CircleX, tone: 'hsl(350 65% 52%)' },
  member_removed: { icon: UserMinus, tone: 'hsl(350 65% 52%)' },
  invite_accepted: { icon: CircleCheck, tone: 'hsl(150 45% 38%)' },
  invite_declined: { icon: CircleX, tone: 'hsl(350 65% 52%)' },
  role_changed: { icon: Shield, tone: 'hsl(265 45% 52%)' },
  honour_granted: { icon: Award, tone: 'hsl(35 70% 42%)' },
  honour_revoked: { icon: Award, tone: 'hsl(350 65% 52%)' },
  moderation: { icon: EyeOff, tone: 'hsl(350 65% 52%)' },
  moderation_lifted: { icon: Eye, tone: 'hsl(150 45% 38%)' },
  sparks_adjusted: { icon: Sparkles, tone: 'hsl(35 70% 42%)' },
  auction_won: { icon: Gavel, tone: 'hsl(35 70% 42%)' },
  complaint_decided: { icon: Flag, tone: 'hsl(215 60% 50%)' },
  suggestion_answered: { icon: Lightbulb, tone: 'hsl(35 70% 42%)' },
  system_alert: { icon: Server, tone: 'hsl(350 65% 52%)' },
  user_registered: { icon: UserPlus, tone: 'hsl(150 45% 38%)' },
  story_like: { icon: Heart, tone: 'hsl(350 65% 52%)' },
  story_comment: { icon: MessageCircle, tone: 'hsl(215 60% 50%)' },
  story_reply: { icon: MessageCircle, tone: 'hsl(215 60% 50%)' },
  editorial_new: { icon: Feather, tone: 'hsl(265 45% 52%)' },
  editorial_note: { icon: Feather, tone: 'hsl(35 70% 42%)' },
  editorial_proposal: { icon: Feather, tone: 'hsl(35 70% 42%)' },
};

const UNKNOWN = { icon: Bell, tone: 'hsl(215 60% 50%)' };

/** Decisions: what happened comes first, then what it was about. */
const HEADINGS = {
  request_approved: 'Погоджено',
  request_rejected: 'Відхилено',
  member_removed: 'Прибрано',
  role_changed: 'Твоя роль',
  honour_granted: 'Тобі присвоєно',
  honour_revoked: 'Відкликано',
  moderation: 'Модерація',
  moderation_lifted: 'Модерація',
  sparks_adjusted: 'Іскри',
  auction_won: 'Аукціон',
  complaint_decided: 'Скаргу розглянуто',
  suggestion_answered: 'Відповідь на пропозицію',
  editorial_new: 'Новий твір, який можна редагувати',
  editorial_note: 'Редакція залишила помітку',
  editorial_proposal: 'Редакція пропонує свій варіант',
  system_alert: 'Сервер',
  user_registered: 'Новий користувач',
} satisfies Partial<Record<Kind, string>>;
type Decision = keyof typeof HEADINGS;
const isDecision = (kind: Kind): kind is Decision => kind in HEADINGS;

/** The drawing of the reaction a notification names; nothing for one this version does not know. */
function ReactionIcon({ kind }: { kind: string }) {
  const found = REACTIONS.find((one) => one.kind === kind);
  return found ? (
    <span role="img" aria-label={found.label} className="inline-block align-text-bottom">
      <found.Icon size={18} />
    </span>
  ) : null;
}

/** What happened, said of one person and of several. */
const VERBS: Record<Exclude<Kind, Decision>, [string, string]> = {
  like: ['реагує на твій допис', 'реагують на твій допис'],
  repost: ['поширює твій твір', 'поширили твій твір'],
  save: ['ставить на полицю твій твір', 'поставили на полицю твій твір'],
  reply: ['відповідає тобі', 'відповідають тобі'],
  work_comment: ['коментує твій твір', 'коментують твій твір'],
  message_reaction: ['реагує на твоє повідомлення', 'реагують на твоє повідомлення'],
  story_like: ['вподобує твою історію', 'вподобали твою історію'],
  story_comment: ['коментує твою історію', 'коментують твою історію'],
  story_reply: ['відповідає тобі під історією', 'відповідають тобі під історією'],
  follow: ['дружить з тобою', 'дружать з тобою'],
  mention: ['згадує тебе', 'згадують тебе'],
  community_invite: ['запрошує тебе в спільноту', 'запрошують тебе в спільноту'],
  event_invite: ['запрошує тебе на подію', 'запрошують тебе на подію'],
  team_invite: ['запрошує тебе в команду події', 'запрошують тебе в команду події'],
  event_changed: ['змінює подію', 'змінюють подію'],
  event_cancelled: ['скасовує подію', 'скасовують подію'],
  contest_results: ['підбиває підсумки конкурсу', 'підбивають підсумки конкурсу'],
  contest_published: ['оголошує конкурс', 'оголошують конкурс'],
  contest_closing: ['— прийом робіт скоро закінчиться', '— прийом робіт скоро закінчиться'],
  contest_joined: ['— твою участь прийнято в конкурсі', '— твою участь прийнято в конкурсі'],
  contest_full: ['— усі місця зайняті в конкурсі', '— усі місця зайняті в конкурсі'],
  contest_changed: ['змінює умови конкурсу', 'змінюють умови конкурсу'],
  contest_cancelled: ['скасовує конкурс', 'скасовують конкурс'],
  contest_judge_invite: ['запрошує тебе судити конкурс', 'запрошують тебе судити конкурс'],
  contest_judging: ['— роботи чекають на твою оцінку', '— роботи чекають на твою оцінку'],
  duel_challenge: ['викликає тебе на дуель', 'викликають тебе на дуель'],
  duel_update: ['— новини вашої дуелі', '— новини ваших дуелей'],
  request_new: ['чекає на твоє рішення', 'чекають на твоє рішення'],
  invite_accepted: ['приймає запрошення', 'приймають запрошення'],
  invite_declined: ['відхиляє запрошення', 'відхиляють запрошення'],
};

/** These are about a post; the community or event it sits in is only where that happened. */
const ABOUT_POST: Kind[] = ['like', 'reply', 'work_comment', 'mention'];

function names(note: Notification): ReactNode {
  const first = note.actors[0] ?? note.actor;
  if (!first) return <strong>Escapism</strong>;
  const who = (
    <strong>
      {first.alias}
      <UserBadge appearance={first.appearance} size={14} />
    </strong>
  );
  const rest = note.count - 1;
  if (rest < 1) return who;
  const few = rest % 10 >= 1 && rest % 10 <= 4 && (rest % 100 < 11 || rest % 100 > 14);
  return (
    <>
      {who} та ще {rest}{' '}
      {rest % 10 === 1 && rest % 100 !== 11 ? 'людина' : few ? 'людини' : 'людей'}
    </>
  );
}

function subjectOf(note: Notification): string {
  const { type, title } = note.target;
  if (note.kind === 'mention' && note.link && !title)
    return note.link.startsWith('/chat') ? ' у загальному чаті' : ' в історії';
  if (!title || type === 'profile' || type === 'post') return '';
  // Named in a chat or on a story, not in a post.
  if (note.kind === 'mention' && note.link) return ` у чаті «${title}»`;
  // Inside a community or an event, say where the post is.
  if (ABOUT_POST.includes(note.kind))
    return type === 'community' ? ` у спільноті «${title}»` : ` у події «${title}»`;
  return ` «${title}»`;
}

/** Where a notification leads: the post it is about, or the community, event, contest or person. */
export function targetOf(note: Notification): string {
  if (note.link) return note.link;
  if (note.post_id && ABOUT_POST.includes(note.kind)) return `/posts/${note.post_id}`;
  // Named in a community's chat: the chat is where it was said.
  if (note.kind === 'mention' && note.target.slug && note.target.type === 'community')
    return `/messages/c/${note.target.slug}`;
  if (note.kind === 'follow' && note.actor) return `/authors/${note.actor.slug}`;
  const { type, slug } = note.target;
  if (slug && type === 'community') return `/communities/${slug}`;
  if (slug && type === 'event') return `/events/${slug}`;
  if (slug && type === 'contest') return `/contests/${slug}`;
  if (type === 'duel' && note.target.id) return `/duels/${note.target.id}`;
  if (slug && type === 'profile') return `/authors/${slug}`;
  return note.post_id ? `/posts/${note.post_id}` : '/notifications';
}

export function NoteRow({ note, onOpen }: { note: Notification; onOpen?: () => void }) {
  const read = useReadNotifications();
  // A tab left open since before an update can be sent a kind it has never heard of.
  const kind = (KIND as Partial<typeof KIND>)[note.kind] ?? UNKNOWN;
  const Icon = kind.icon;
  // None where the platform itself speaks.
  const faces = (note.actors.length ? note.actors : note.actor ? [note.actor] : []).slice(0, 2);
  return (
    <Link
      to={targetOf(note)}
      // The page it leads to marks what the notification is about.
      state={{ marked: true }}
      className={`sp-row ${note.read ? '' : 'is-unread'}`}
      style={{ '--tone': kind.tone } as CSSProperties}
      onClick={() => {
        if (!note.read) read.mutate([note.id]);
        onOpen?.();
      }}
    >
      <span className={`sp-row-face ${faces.length > 1 ? 'is-stack' : ''}`}>
        {faces.length ? (
          faces.map((face) => (
            <Avatar key={face.slug} name={face.alias} appearance={face.appearance} />
          ))
        ) : (
          <span className="sp-row-system">
            <Icon aria-hidden="true" size={20} />
          </span>
        )}
        <span className="sp-row-kind">
          <Icon aria-hidden="true" size={11} strokeWidth={2.6} />
        </span>
      </span>
      <span className="sp-row-text">
        <span>
          {isDecision(note.kind) ? (
            <>
              <strong>{HEADINGS[note.kind]}:</strong> {note.subject}
            </>
          ) : (
            <>
              {names(note)}{' '}
              {note.kind === 'team_invite' && note.target.type === 'duel'
                ? 'кличе тебе в команду на дуель'
                : note.kind === 'like' && !note.post_id
                  ? note.count > 1
                    ? 'вподобали твій твір'
                    : 'вподобує твій твір'
                  : ((VERBS as Partial<typeof VERBS>)[note.kind]?.[note.count > 1 ? 1 : 0] ??
                    '— щось нове, онови сторінку')}
              {note.kind === 'message_reaction' ? (
                <>
                  {' '}
                  <ReactionIcon kind={note.subject} />
                </>
              ) : note.subject && note.kind !== 'mention' ? (
                `: ${note.subject}`
              ) : (
                subjectOf(note)
              )}
              {note.work_title ? (
                <>
                  {note.kind === 'work_comment' ? '' : ' до'} «{note.work_title}»
                </>
              ) : null}
            </>
          )}
        </span>
        {note.note ? (
          <small className="sp-row-note">
            {note.kind === 'message_reaction'
              ? `«${inLine(plain(note.note)).slice(0, 140)}»`
              : note.kind === 'request_new'
                ? `«${note.note}»`
                : note.kind === 'mention'
                  ? `«${inLine(plain(note.note)).slice(0, 140)}»`
                  : note.kind === 'story_comment' || note.kind === 'story_reply'
                    ? // The address an answer opens with says nothing new to the one answered.
                      `«${plain(note.note).replace(/^@[\w-]+\s+/, '')}»`
                    : note.kind === 'honour_granted' ||
                        note.kind === 'complaint_decided' ||
                        note.kind === 'suggestion_answered' ||
                        note.kind === 'system_alert'
                      ? note.note
                      : `Причина: ${note.note}`}
          </small>
        ) : null}
        {note.snippet ? <small>«{plain(note.snippet).slice(0, 140)}»</small> : null}
      </span>
      <span className="sp-row-meta">
        <time dateTime={note.created_at}>{since(note.created_at)}</time>
        {note.read ? null : <span className="sp-dot" aria-label="Непрочитане" />}
      </span>
    </Link>
  );
}

/** The picture of a community in a list: its avatar, or the first letter of its name. */
export function GroupFace({ chat }: { chat: Pick<GroupChat, 'name' | 'avatar_url'> }) {
  return (
    <span className="gc-face" aria-hidden="true">
      {chat.avatar_url ? (
        <img src={chat.avatar_url} alt="" loading="lazy" />
      ) : (
        chat.name.trim().charAt(0).toUpperCase()
      )}
    </span>
  );
}

/** A community's chat in the list of chats; it opens on the thread with most to read. */
export function GroupRow({
  chat,
  active = false,
  onOpen,
}: {
  chat: GroupChat;
  active?: boolean;
  onOpen?: () => void;
}) {
  const topic = chat.unread_topic_id ? `/${chat.unread_topic_id}` : '';
  return (
    <Link
      to={`/messages/c/${chat.slug}${topic}`}
      className={`sp-row ${active ? 'is-active' : ''} ${chat.unread ? 'is-unread' : ''}`}
      aria-current={active ? 'page' : undefined}
      onClick={onOpen}
    >
      <span className="sp-row-face">
        <GroupFace chat={chat} />
      </span>
      <span className="sp-row-text">
        <strong>
          <span className="sp-row-name">{chat.name}</span>
          <Users aria-hidden="true" size={14} />
        </strong>
        <small>
          {chat.last_message
            ? `${chat.last_author ?? ''}: ${inLine(plain(chat.last_message))}`
            : 'У чаті ще тихо'}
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
          <span className="sp-row-name">{chat.with.alias}</span>
          <UserBadge appearance={chat.with.appearance} size={14} />
        </strong>
        <small>
          {chat.last_mine ? 'Ти: ' : ''}
          {chat.last_message ? inLine(plain(chat.last_message)) : 'Розмова без повідомлень'}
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
  const entries = (notes.data?.pages[0] ?? []).slice(0, 12);
  const unread = useCounts().notifications > 0;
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
        {notes.data && !entries.length ? (
          <div className="sp-empty">
            <Bell aria-hidden="true" size={32} />
            <p>Тут з’являться вподобання, відповіді й нові підписники.</p>
          </div>
        ) : null}
        {entries.map((note) => (
          <NoteRow key={note.id} note={note} onOpen={close} />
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
  const groups = useGroupChats();
  // Only the communities that have something to read, so the popup stays a glance.
  const lively = (groups.data ?? []).filter((chat) => chat.unread > 0).slice(0, 4);
  return (
    <>
      <header className="ib-pop-head">
        <h2>Повідомлення</h2>
      </header>
      <div className="ib-pop-list">
        {chats.isPending ? <p className="sp-empty">Завантажуємо…</p> : null}
        {chats.data && !chats.data.length && !lively.length ? (
          <div className="sp-empty">
            <MessageCircle aria-hidden="true" size={32} />
            <p>Напиши комусь зі сторінки автора — розмова з’явиться тут.</p>
          </div>
        ) : null}
        {lively.map((chat) => (
          <GroupRow key={chat.slug} chat={chat} onOpen={close} />
        ))}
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
