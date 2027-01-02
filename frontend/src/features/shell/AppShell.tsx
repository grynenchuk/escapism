import '@/pages/reader/feed.css';
import './shell.css';
import './paper.css';

import { Compass, LogOut, Menu, Search } from 'lucide-react';
import {
  type CSSProperties,
  type ReactNode,
  type SyntheticEvent,
  useCallback,
  useState,
} from 'react';
import { Link, useLocation, useNavigate } from 'react-router';

import { type Me, useMe, useSignOut } from '@/features/auth/session';
import { HeaderDecor, MenuDecor, NameDecor } from '@/features/decor/Decor';
import { type Appearance, useDesigns } from '@/features/economy/api';
import { useChatUnread } from '@/features/chat/chat';
import { BalanceChip } from '@/features/economy/BalanceChip';
import { dress, PinnedBadge, UserBadge } from '@/features/economy/Cosmetics';
import { Emblem } from '@/features/economy/Emblem';
import { ModeSwitch } from '@/features/economy/ModeSwitch';
import { overlay, usePreview } from '@/features/economy/preview';
import { PreviewBar } from '@/features/economy/PreviewBar';
import { FooterLinks } from '@/features/feedback/FooterLinks';
import { MessagesPopover, NotificationsPopover } from '@/features/inbox/InboxParts';
import { useCounts } from '@/features/social/social';
import { Tour } from '@/features/tour/Tour';
import { LegalLinks } from '@/shared/components/LegalLinks';
import { SearchField } from '@/shared/components/SearchField';

import { hue } from '@/shared/lib/hue';
import { useKeyboard } from '@/shared/lib/useKeyboard';
import { isActive, type NavItem, navigationFor, type SectionId } from './navigation';
import { NavSections } from './NavSections';
import { SystemPanel } from './SystemPanel';
import { Photo } from './Face';
import { useClosedSections } from './useClosedSections';

/*
 * The one frame for everything a signed-in person sees. Wide screens get a rail of sections and a top
 * bar; phones get a top bar and a fixed tab bar under the thumb, with the rest in the "Ще" sheet. Every
 * menu here is built from navigation.ts, with one rule for the active section.
 */

export { hue, Photo };

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .map((part) => part[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

/** A stable hue per name, so each person keeps their own colour everywhere. */
export function Avatar({
  name,
  size = 'md',
  appearance,
  first,
}: {
  name: string;
  size?: 'sm' | 'md' | 'lg';
  /** What the person wears from the shop: their frame, emblem and effect. */
  appearance?: Appearance | undefined;
  /** At the top of a page: the photo is loaded before others. */
  first?: boolean;
}) {
  const className = `feed-avatar feed-avatar-${size}`;
  const style = { '--h': hue(name) } as CSSProperties;
  const photo = appearance?.['photo'];
  if (
    appearance?.['avatar'] ||
    appearance?.['frame'] ||
    appearance?.['icon'] ||
    appearance?.['effect']
  )
    return (
      <DressedAvatar
        className={className}
        style={style}
        name={name}
        worn={appearance}
        first={first}
      />
    );
  return (
    <span aria-hidden="true" className={className} style={style}>
      {photo ? <Photo id={photo} letters={initials(name)} first={first} /> : initials(name)}
    </span>
  );
}

/** Apart from the plain avatar, so that only dressed ones need to know how items look. */
function DressedAvatar({
  name,
  worn,
  className,
  style,
  first,
}: {
  name: string;
  worn: Appearance;
  first: boolean | undefined;
  className: string;
  style: CSSProperties;
}) {
  const look = dress(useDesigns(), worn);
  return (
    <span
      aria-hidden="true"
      className={`${className} ${look.className}`}
      style={{ ...style, ...look.style }}
    >
      {worn['photo'] ? (
        <Photo id={worn['photo']} letters={initials(name)} first={first} />
      ) : look.emblem ? (
        <Emblem {...look.emblem} />
      ) : look.Icon ? (
        <look.Icon size="55%" />
      ) : (
        initials(name)
      )}
    </span>
  );
}

/** The one counter style for every menu. Hidden at zero. */
function Badge({ item }: { item: NavItem }) {
  const counts = useCounts();
  const chat = useChatUnread();
  const count = {
    chat,
    messages: counts.messages,
    notifications: counts.notifications,
    administration: counts.requests + counts.complaints + counts.suggestions,
  }[item.id];
  if (!count) return null;
  const meaning = item.id === 'administration' ? 'звернень чекає' : 'нових';
  return (
    <span className="shell-badge" aria-label={`${String(count)} ${meaning}`}>
      {count > 99 ? '99+' : count}
    </span>
  );
}

/** New private messages and new words in the general chat: the phone's one door to both. */
function ChatsBadge() {
  const count = useCounts().messages + useChatUnread();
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
  to,
  className,
  iconSize,
  tab = false,
}: {
  item: NavItem;
  me: Me | null | undefined;
  /** Where to lead instead of the item's own page. */
  to?: string | undefined;
  className: string;
  iconSize: number;
  /** In the phone tab bar, where «Чати» stands for the general chat too. */
  tab?: boolean;
}) {
  const { pathname } = useLocation();
  const chats = tab && item.id === 'messages';
  const active = isActive(item, pathname, me) || (chats && /^\/chat(\/|$)/.test(pathname));
  const Icon = item.icon;
  return (
    <Link
      to={to ?? (me && item.toFor ? item.toFor(me) : item.to)}
      aria-current={active ? 'page' : undefined}
      className={`${className} ${active ? 'is-active' : ''} ${item.accent ? 'is-accent' : ''}`}
    >
      <span className="shell-icon">
        <Icon aria-hidden="true" size={iconSize} />
        {chats ? <ChatsBadge /> : <Badge item={item} />}
      </span>
      <span>{(tab && item.tabLabel) || item.label}</span>
    </Link>
  );
}

/** Profile, secondary sections, theme and sign-out: the same contents on every screen size. */
function PersonalMenu({
  me,
  onTour,
  closed,
  onToggle,
}: {
  me: Me;
  onTour: () => void;
  closed: SectionId[];
  onToggle: (id: SectionId) => void;
}) {
  const nav = navigationFor(me);
  const signOut = useSignOut();
  const navigate = useNavigate();
  return (
    <>
      <MenuDecor />
      <div className="shell-menu">
        <Link to={`/authors/${me.slug}`} className="shell-menu-person">
          <Avatar name={me.alias} appearance={me.appearance} />
          <span>
            <strong>
              {me.alias}
              <UserBadge appearance={me.appearance} />
            </strong>
            <small>@{me.slug} · мій профіль</small>
          </span>
        </Link>

        {nav.more.some((item) => item.group === 'primary') ? (
          <nav aria-label="Розділи" className="shell-menu-group shell-menu-sections">
            <NavSections
              items={nav.more.filter((item) => item.group === 'primary')}
              me={me}
              closed={closed}
              onToggle={onToggle}
            >
              {(item) => (
                <NavEntry
                  key={item.id}
                  item={item}
                  me={me}
                  className="shell-menu-link"
                  iconSize={19}
                />
              )}
            </NavSections>
          </nav>
        ) : null}

        <nav aria-label="Особисте" className="shell-menu-group">
          {nav.personal
            .filter((entry) => entry.id !== 'profile')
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

        <nav aria-label="Підтримка і зв'язок" className="shell-menu-group">
          <p className="shell-group-title">Підтримка і зв'язок</p>
          {nav.help.map((item) => (
            <NavEntry key={item.id} item={item} me={me} className="shell-menu-link" iconSize={19} />
          ))}
          <button type="button" className="shell-menu-link" onClick={onTour}>
            <span className="shell-icon">
              <Compass aria-hidden="true" size={19} />
            </span>
            <span>Екскурсія сайтом</span>
          </button>
        </nav>

        {nav.workspaces.length ? (
          <nav aria-label="Робочі простори" className="shell-menu-group">
            <p className="shell-group-title">Робочі простори</p>
            {nav.workspaces.map((item) => (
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

        <div className="shell-menu-group">
          <p className="shell-group-title">Тема</p>
          <ModeSwitch />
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
        <LegalLinks className="px-3 pt-2" />
      </div>
    </>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const me = useMe().data;
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = useCallback(() => {
    setMenuOpen(false);
  }, []);
  const [tourAsked, setTourAsked] = useState(false);
  const [closed, toggleSection] = useClosedSections();
  useKeyboard();
  const nav = navigationFor(me);
  const alias = me?.alias ?? 'Гість';
  const preview = usePreview();
  // One's own avatar also shows what is being tried on.
  const worn = overlay(me?.appearance ?? {}, preview);

  const { pathname } = useLocation();
  const [term, setTerm] = useState('');
  const search = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const q = term.trim();
    (document.activeElement as HTMLElement | null)?.blur();
    void navigate(q ? `/read?q=${encodeURIComponent(q)}` : '/read');
    setTerm('');
  };

  return (
    <div className="feed shell" data-garland-scope="">
      <a href="#content" className="shell-skip">
        Перейти до вмісту
      </a>

      <aside className="feed-rail" aria-label="Розділи">
        <Link to="/reader" className="feed-brand">
          ESCAPISM<span>.</span>
          <NameDecor />
        </Link>
        <nav aria-label="Основні розділи" className="shell-rail-group">
          <NavSections items={nav.primary} me={me} closed={closed} onToggle={toggleSection}>
            {(item) => (
              <NavEntry
                key={item.id}
                item={item}
                me={me}
                className="feed-rail-link"
                iconSize={19}
              />
            )}
          </NavSections>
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
        <nav aria-label="Підтримка і зв'язок" className="shell-rail-group">
          {nav.help.map((item) => (
            <NavEntry key={item.id} item={item} me={me} className="feed-rail-link" iconSize={19} />
          ))}
        </nav>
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
            <NameDecor />
          </Link>
          {/* The catalogue has its own, larger field: a second one above it would only confuse. */}
          {/^\/read(\/|$)/.test(pathname) ? null : (
            <form role="search" className="feed-search" onSubmit={search}>
              <SearchField
                label="Пошук"
                placeholder="Пошук творів і авторів…"
                value={term}
                onChange={setTerm}
              />
            </form>
          )}
          <Link
            to="/read"
            state={{ focusSearch: true }}
            className="shell-icon-button shell-search-link"
            aria-label="Пошук"
          >
            <Search aria-hidden="true" size={20} />
          </Link>
          {me ? <BalanceChip /> : null}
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
            <Avatar name={alias} appearance={worn} first />
            <PinnedBadge appearance={worn} />
          </button>
          <HeaderDecor />
        </header>

        <main id="content" tabIndex={-1} className="shell-content">
          {children}
        </main>
        {/* Chats fill the screen; the menu has the same links there. */}
        {/^\/(messages|chat)(\/|$)/.test(pathname) ? null : (
          <footer className="shell-footer">
            <FooterLinks />
            <LegalLinks />
          </footer>
        )}
      </div>

      <nav className="feed-tabs shell-tabs" aria-label="Основна навігація">
        {nav.tabs.map((item) => (
          <NavEntry
            key={item.id}
            item={item}
            me={me}
            // The centre tab starts a new work at once: drafts are on the same page, below.
            to={item.accent ? `${item.to}#new` : undefined}
            className="feed-tab"
            iconSize={22}
            tab
          />
        ))}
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
            </span>
            <span>Меню</span>
          </button>
        ) : null}
      </nav>

      <PreviewBar />

      <SystemPanel open={menuOpen} onClose={closeMenu} title="Мій простір">
        {me ? (
          <PersonalMenu
            me={me}
            closed={closed}
            onToggle={toggleSection}
            onTour={() => {
              closeMenu();
              setTourAsked(true);
            }}
          />
        ) : null}
      </SystemPanel>
      {me ? (
        <Tour
          me={me}
          asked={tourAsked}
          onClose={() => {
            setTourAsked(false);
          }}
        />
      ) : null}
    </div>
  );
}
