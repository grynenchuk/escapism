import '@/pages/reader/feed.css';
import './shell.css';
import './paper.css';

import { BookOpen, FilePen, Hash, LogOut, Menu, Search } from 'lucide-react';
import {
  type CSSProperties,
  type ReactNode,
  type SyntheticEvent,
  useCallback,
  useState,
} from 'react';
import { Link, useLocation, useNavigate } from 'react-router';

import { type Me, useMe, useSignOut } from '@/features/auth/session';
import { MessagesPopover, NotificationsPopover } from '@/features/inbox/InboxParts';
import { useCounts } from '@/features/social/social';
import { ThemeSwitch } from '@/shared/theme/ThemeSwitch';

import { isActive, type NavItem, navigationFor } from './navigation';
import { SystemPanel } from './SystemPanel';

/*
 * The one frame for everything a signed-in person sees. Wide screens get a rail of sections and a top
 * bar; phones get a top bar and a fixed tab bar under the thumb, with the rest in the "Ще" sheet. Every
 * menu here is built from navigation.ts, with one rule for the active section.
 */

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .map((part) => part[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

/** A stable hue per name, so each person keeps their own colour everywhere. */
export function hue(seed: string): number {
  let sum = 0;
  for (const char of seed) sum = (sum * 31 + char.charCodeAt(0)) % 360;
  return 200 + (sum % 160);
}

export function Avatar({ name, size = 'md' }: { name: string; size?: 'sm' | 'md' | 'lg' }) {
  return (
    <span
      aria-hidden="true"
      className={`feed-avatar feed-avatar-${size}`}
      style={{ '--h': hue(name) } as CSSProperties}
    >
      {initials(name)}
    </span>
  );
}

/** The one counter style for every menu. Hidden at zero. */
function Badge({ item }: { item: NavItem }) {
  const counts = useCounts();
  const count = { messages: counts.messages, notifications: counts.notifications }[item.id];
  if (!count) return null;
  return (
    <span className="shell-badge" aria-label={`${String(count)} нових`}>
      {count > 99 ? '99+' : count}
    </span>
  );
}

/** Everything new behind the "Меню" button: notifications and messages that are not on the bar. */
function MenuBadge() {
  const counts = useCounts();
  const count = counts.notifications + counts.messages;
  if (!count) return null;
  return (
    <span className="shell-badge" aria-label={`${String(count)} нових`}>
      {count > 99 ? '99+' : count}
    </span>
  );
}

function NavEntry({
  item,
  me,
  className,
  iconSize,
}: {
  item: NavItem;
  me: Me | null | undefined;
  className: string;
  iconSize: number;
}) {
  const { pathname } = useLocation();
  const active = isActive(item, pathname, me);
  const Icon = item.icon;
  return (
    <Link
      to={me && item.toFor ? item.toFor(me) : item.to}
      aria-current={active ? 'page' : undefined}
      className={`${className} ${active ? 'is-active' : ''} ${item.accent ? 'is-accent' : ''}`}
    >
      <span className="shell-icon">
        <Icon aria-hidden="true" size={iconSize} />
        <Badge item={item} />
      </span>
      <span>{item.label}</span>
    </Link>
  );
}

/** What the centre "Писати" button offers: the real ways to start writing on Escapism. */
function CreateMenu({ onClose }: { onClose: () => void }) {
  const entries = [
    {
      to: '/author#new',
      icon: FilePen,
      title: 'Новий твір',
      text: 'Вірш, проза чи есей: почни чернетку',
    },
    { to: '/author', icon: BookOpen, title: 'Мої чернетки', text: 'Продовжити те, що вже пишеш' },
    {
      to: '/discussions?new=1',
      icon: Hash,
      title: 'Нова тема',
      text: 'Обговорення про літературу',
    },
  ];
  return (
    <ul className="shell-create">
      {entries.map(({ to, icon: Icon, title, text }) => (
        <li key={to}>
          <Link to={to} onClick={onClose}>
            <span className="shell-create-icon">
              <Icon aria-hidden="true" size={20} />
            </span>
            <span>
              <strong>{title}</strong>
              <small>{text}</small>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Profile, secondary sections, theme and sign-out: the same contents on every screen size. */
function PersonalMenu({ me }: { me: Me }) {
  const nav = navigationFor(me);
  const signOut = useSignOut();
  const navigate = useNavigate();
  return (
    <div className="shell-menu">
      <Link to={`/authors/${me.slug}`} className="shell-menu-person">
        <Avatar name={me.alias} />
        <span>
          <strong>{me.alias}</strong>
          <small>@{me.slug} · мій профіль</small>
        </span>
      </Link>

      {nav.more.some((item) => item.group === 'primary') ? (
        <nav aria-label="Розділи" className="shell-menu-group shell-menu-sections">
          <p className="shell-group-title">Розділи</p>
          {nav.more
            .filter((item) => item.group === 'primary')
            .map((item) => (
              <NavEntry
                key={item.id}
                item={item}
                me={me}
                className="shell-menu-link"
                iconSize={19}
              />
            ))}
        </nav>
      ) : null}

      <nav aria-label="Особисте" className="shell-menu-group">
        {nav.personal
          .filter((entry) => entry.id === 'account')
          .map((entry) => (
            <NavEntry
              key={entry.id}
              item={entry}
              me={me}
              className="shell-menu-link"
              iconSize={19}
            />
          ))}
      </nav>

      {nav.workspaces.length ? (
        <nav aria-label="Робочі простори" className="shell-menu-group">
          <p className="shell-group-title">Робочі простори</p>
          {nav.workspaces.map((item) => (
            <NavEntry key={item.id} item={item} me={me} className="shell-menu-link" iconSize={19} />
          ))}
        </nav>
      ) : null}

      <div className="shell-menu-group">
        <p className="shell-group-title">Тема</p>
        <ThemeSwitch />
      </div>

      <button
        type="button"
        className="shell-menu-link shell-menu-danger"
        disabled={signOut.isPending}
        onClick={() => {
          signOut.mutate(undefined, { onSettled: () => void navigate('/') });
        }}
      >
        <span className="shell-icon">
          <LogOut aria-hidden="true" size={19} />
        </span>
        <span>{signOut.isPending ? 'Виходимо…' : 'Вийти'}</span>
      </button>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const me = useMe().data;
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const closeCreate = useCallback(() => {
    setCreateOpen(false);
  }, []);
  const closeMenu = useCallback(() => {
    setMenuOpen(false);
  }, []);
  const nav = navigationFor(me);
  const alias = me?.alias ?? 'Гість';

  const search = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const term = new FormData(event.currentTarget).get('q');
    void navigate(
      `/read${typeof term === 'string' && term ? `?q=${encodeURIComponent(term)}` : ''}`,
    );
  };

  return (
    <div className="feed shell">
      <a href="#content" className="shell-skip">
        Перейти до вмісту
      </a>

      <aside className="feed-rail" aria-label="Розділи">
        <Link to="/reader" className="feed-brand">
          ESCAPISM<span>.</span>
        </Link>
        <nav aria-label="Основні розділи" className="shell-rail-group">
          {nav.primary.map((item) => (
            <NavEntry key={item.id} item={item} me={me} className="feed-rail-link" iconSize={19} />
          ))}
        </nav>
        {nav.workspaces.length ? (
          <nav aria-label="Робочі простори" className="shell-rail-group">
            <p className="shell-group-title">Робочі простори</p>
            {nav.workspaces.map((item) => (
              <NavEntry
                key={item.id}
                item={item}
                me={me}
                className="feed-rail-link"
                iconSize={19}
              />
            ))}
          </nav>
        ) : null}
        <div className="shell-rail-foot">
          {nav.personal.map((item) => (
            <NavEntry key={item.id} item={item} me={me} className="feed-rail-link" iconSize={19} />
          ))}
        </div>
      </aside>

      <div className="feed-main">
        <header className="feed-top">
          <Link to="/reader" className="feed-brand feed-brand-compact">
            ESCAPISM<span>.</span>
          </Link>
          <form role="search" className="feed-search" onSubmit={search}>
            <Search aria-hidden="true" size={18} />
            <label className="sr-only" htmlFor="shell-search">
              Пошук
            </label>
            <input id="shell-search" name="q" type="search" placeholder="Пошук творів і авторів…" />
          </form>
          <Link to="/read" className="shell-icon-button shell-search-link" aria-label="Пошук">
            <Search aria-hidden="true" size={20} />
          </Link>
          <span className="shell-top-action">
            <MessagesPopover />
          </span>
          <span className="shell-top-bell">
            <NotificationsPopover />
          </span>
          <button
            type="button"
            className="feed-me shell-me"
            aria-label="Мій простір"
            aria-haspopup="dialog"
            aria-expanded={menuOpen}
            onClick={() => {
              setMenuOpen(true);
            }}
          >
            <Avatar name={alias} />
          </button>
        </header>

        <main id="content" tabIndex={-1} className="shell-content">
          {children}
        </main>
      </div>

      <nav className="feed-tabs shell-tabs" aria-label="Основна навігація">
        {nav.tabs.map((item) =>
          item.accent ? (
            <button
              key={item.id}
              type="button"
              className="feed-tab is-accent"
              aria-haspopup="dialog"
              aria-expanded={createOpen}
              onClick={() => {
                setCreateOpen(true);
              }}
            >
              <span className="shell-icon">
                <item.icon aria-hidden="true" size={22} />
              </span>
              <span>{item.label}</span>
            </button>
          ) : (
            <NavEntry key={item.id} item={item} me={me} className="feed-tab" iconSize={22} />
          ),
        )}
        {me ? (
          <button
            type="button"
            className="feed-tab shell-tab-menu"
            aria-haspopup="dialog"
            aria-expanded={menuOpen}
            onClick={() => {
              setMenuOpen(true);
            }}
          >
            <span className="shell-icon">
              <Menu aria-hidden="true" size={22} />
              <MenuBadge />
            </span>
            <span>Меню</span>
          </button>
        ) : null}
      </nav>

      <SystemPanel open={createOpen} onClose={closeCreate} title="Що пишемо?">
        <CreateMenu onClose={closeCreate} />
      </SystemPanel>

      <SystemPanel open={menuOpen} onClose={closeMenu} title="Мій простір">
        {me ? <PersonalMenu me={me} /> : null}
      </SystemPanel>
    </div>
  );
}
