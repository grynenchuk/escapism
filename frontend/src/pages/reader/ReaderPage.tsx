import './reader.css';
import './feed.css';

import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  Bell,
  BookOpen,
  Bookmark,
  CalendarDays,
  Feather,
  FolderHeart,
  Heart,
  Home,
  MessageCircle,
  PenLine,
  Search,
  Share2,
  Sparkles,
  Star,
  UserRound,
  UsersRound,
} from 'lucide-react';
import { type CSSProperties, useState } from 'react';
import { Link, NavLink } from 'react-router';

import { useMe } from '@/features/auth/session';
import { EchoExplorer } from '@/features/workspaces/EchoExplorer';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';

type Work = components['schemas']['WorkCard'];

const NAV = [
  { to: '/reader', label: 'Головна', icon: Home },
  { to: '/read', label: 'Читати', icon: BookOpen },
  { to: '/author', label: 'Писати', icon: PenLine },
  { to: '/reader#community', label: 'Спільноти', icon: UsersRound },
  { to: '/reader#events', label: 'Події', icon: CalendarDays },
  { to: '/account', label: 'Профіль', icon: UserRound },
] as const;

/** Phones get the five that matter most, with writing raised in the middle. */
const TABS = [
  { to: '/reader', label: 'Головна', icon: Home },
  { to: '/read', label: 'Читати', icon: BookOpen },
  { to: '/author', label: 'Писати', icon: Feather, accent: true },
  { to: '/reader#community', label: 'Люди', icon: UsersRound },
  { to: '/account', label: 'Профіль', icon: UserRound },
] as const;

function initials(name: string): string {
  return name
    .split(/\s+/)
    .map((part) => part[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

/** A stable warm hue per name, so each author keeps their own colour across the page. */
function hue(seed: string): number {
  let sum = 0;
  for (const char of seed) sum = (sum * 31 + char.charCodeAt(0)) % 360;
  return 200 + (sum % 160);
}

function ago(date: string): string {
  const hours = Math.max(1, Math.round((Date.now() - new Date(date).getTime()) / 3_600_000));
  if (hours < 24) return `${String(hours)} год тому`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${String(days)} дн тому`;
  return new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'short' }).format(
    new Date(date),
  );
}

function Avatar({ name, size = 'md' }: { name: string; size?: 'sm' | 'md' | 'lg' }) {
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

export function ReaderPage() {
  const person = useMe().data;
  const alias = person?.alias ?? 'читачу';
  const catalogue = useQuery({
    queryKey: ['catalogue', 'latest'],
    queryFn: () => unwrap(api.GET('/api/v1/works', { params: { query: { limit: 12 } } })),
  });
  const works = catalogue.data?.items ?? [];
  const featured = works[0];
  const authors = [...new Map(works.map((work) => [work.author.slug, work.author])).values()];

  return (
    <div className="feed">
      <aside className="feed-rail" aria-label="Розділи">
        <Link to="/reader" className="feed-brand">
          ESCAPISM<span>.</span>
        </Link>
        <nav>
          {NAV.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={label}
              to={to}
              end
              className={({ isActive }) =>
                `feed-rail-link ${isActive && !to.includes('#') ? 'is-active' : ''}`
              }
            >
              <Icon aria-hidden="true" size={19} />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>
      </aside>

      <div className="feed-main">
        <header className="feed-top">
          <Link to="/reader" className="feed-brand feed-brand-compact">
            ESCAPISM<span>.</span>
          </Link>
          <label className="feed-search">
            <Search aria-hidden="true" size={18} />
            <span className="sr-only">Пошук</span>
            <input type="search" placeholder="Пошук творів, авторів, спільнот…" />
          </label>
          <button type="button" className="feed-icon-button" aria-label="Сповіщення">
            <Bell aria-hidden="true" size={20} />
            <span className="feed-badge">3</span>
          </button>
          <Link to="/account" className="feed-me" aria-label="Мій профіль">
            <Avatar name={alias} />
          </Link>
        </header>

        {authors.length ? (
          <section className="feed-stories" aria-label="Автори, яких варто прочитати">
            <Link to="/author" className="feed-story feed-story-new">
              <span className="feed-story-ring">
                <PenLine aria-hidden="true" size={22} />
              </span>
              <span>Твій допис</span>
            </Link>
            {authors.map((author) => (
              <Link key={author.slug} to={`/authors/${author.slug}`} className="feed-story">
                <span className="feed-story-ring">
                  <Avatar name={author.alias} size="lg" />
                </span>
                <span>{author.alias}</span>
              </Link>
            ))}
          </section>
        ) : null}

        <section className="feed-hero" aria-labelledby="feed-title">
          <div className="feed-hero-copy">
            <p className="feed-hello">Привіт, {alias}!</p>
            <h1 id="feed-title">
              Твій простір.
              <br />
              Твої <em>історії.</em>
            </h1>
            <p className="feed-lead">
              Відкривай нові світи, знаходь однодумців і ділись своїми думками.
            </p>
            <div className="feed-hero-actions">
              <a href="#feed" className="feed-pill">
                Читати далі <ArrowRight aria-hidden="true" size={16} />
              </a>
              <a href="#echo" className="feed-link">
                <Sparkles aria-hidden="true" size={16} /> Персональні рекомендації
              </a>
            </div>
          </div>
          {featured ? <DayCard work={featured} /> : null}
        </section>

        {catalogue.isPending ? (
          <div className="feed-skeletons" role="status" aria-label="Завантажуємо стрічку">
            <span />
            <span />
            <span />
          </div>
        ) : null}
        {catalogue.isError ? (
          <p role="alert" className="feed-panel">
            Не вдалося завантажити стрічку. Спробуй оновити сторінку трохи пізніше.
          </p>
        ) : null}

        <div className="feed-grid">
          <section id="feed" className="feed-panel feed-stream" aria-labelledby="stream-title">
            <PanelHead id="stream-title" title="Твоя літературна стрічка" to="/read" />
            {works.length === 0 && !catalogue.isPending ? (
              <p className="feed-quiet">
                Стрічка оживе, щойно автори почнуть публікувати в новому Escapism.
              </p>
            ) : null}
            <div className="feed-posts">
              {works.slice(0, 6).map((work, at) => (
                <Post key={work.id} work={work} big={at === 0} />
              ))}
            </div>
          </section>

          <div id="echo" className="feed-panel feed-echo">
            {works.length ? <EchoExplorer works={works} /> : null}
          </div>
        </div>

        <div className="feed-tiles">
          <section className="feed-panel" aria-labelledby="archive-title">
            <PanelHead id="archive-title" title="Твій літературний архів" />
            <ul className="feed-archive">
              <ArchiveTile icon={BookOpen} label="Продовжити читання" />
              <ArchiveTile icon={Bookmark} label="Збережені твори" />
              <ArchiveTile icon={Heart} label="Улюблені автори" />
              <ArchiveTile icon={FolderHeart} label="Мої добірки" />
            </ul>
          </section>

          <section className="feed-panel feed-studio" aria-labelledby="studio-title">
            <PanelHead id="studio-title" title="Творча майстерня" />
            <div className="feed-studio-body">
              <Feather aria-hidden="true" size={40} />
              <p>
                Твій голос важливий.
                <br />
                Поділись думками зі світом.
              </p>
            </div>
            <Link to="/author" className="feed-pill">
              Написати <ArrowRight aria-hidden="true" size={16} />
            </Link>
          </section>

          <section
            id="community"
            className="feed-panel feed-community"
            aria-labelledby="community-title"
          >
            <PanelHead id="community-title" title="Літературна спільнота" />
            <div className="feed-faces">
              {authors.slice(0, 4).map((author) => (
                <Avatar key={author.slug} name={author.alias} />
              ))}
              {authors.length > 4 ? (
                <span className="feed-avatar feed-avatar-md feed-more">+{authors.length - 4}</span>
              ) : null}
            </div>
            <p className="feed-quiet">Обговорюй, знайомся, надихайся.</p>
          </section>
        </div>
      </div>

      <nav className="feed-tabs" aria-label="Основна навігація">
        {TABS.map(({ to, label, icon: Icon, ...rest }) => (
          <NavLink
            key={label}
            to={to}
            end
            className={({ isActive }) =>
              `feed-tab ${'accent' in rest ? 'feed-tab-accent' : ''} ${isActive && !to.includes('#') ? 'is-active' : ''}`
            }
          >
            <Icon aria-hidden="true" size={22} />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

function PanelHead({ id, title, to }: { id: string; title: string; to?: string }) {
  return (
    <header className="feed-panel-head">
      <h2 id={id}>{title}</h2>
      {to ? (
        <Link to={to} className="feed-more-link">
          Переглянути все <ArrowRight aria-hidden="true" size={14} />
        </Link>
      ) : null}
    </header>
  );
}

function DayCard({ work }: { work: Work }) {
  return (
    <aside className="feed-day" aria-label="Твір дня">
      <div>
        <p className="feed-day-label">
          <Star aria-hidden="true" size={16} /> Твір дня
        </p>
        <h2>{work.title}</h2>
        <p className="feed-day-author">
          <Avatar name={work.author.alias} size="sm" /> {work.author.alias}
        </p>
        <Link to={`/works/${work.slug}`} className="feed-ghost">
          Читати <ArrowRight aria-hidden="true" size={15} />
        </Link>
      </div>
      <span className="feed-cover" style={{ '--h': hue(work.title) } as CSSProperties}>
        <span>{work.title}</span>
      </span>
    </aside>
  );
}

/** A post in the feed: likes and saves are kept on this device until the backend learns them. */
function Post({ work, big }: { work: Work; big: boolean }) {
  const [liked, setLiked] = useState(false);
  const [saved, setSaved] = useState(false);
  const text = work.excerpt || work.summary;
  return (
    <article className={`feed-post ${big ? 'feed-post-big' : ''}`}>
      <header className="feed-post-head">
        <Avatar name={work.author.alias} size="sm" />
        <div>
          <Link to={`/authors/${work.author.slug}`} className="feed-post-author">
            {work.author.alias}
          </Link>
          <span className="feed-post-meta">
            {work.category?.label ?? 'Новий твір'} · {ago(work.published_at)}
          </span>
        </div>
        {big ? <span className="feed-tag">Рекомендація</span> : null}
      </header>
      <Link to={`/works/${work.slug}`} className="feed-post-body">
        <h3>{work.title}</h3>
        {text ? <p>{text}</p> : null}
        <span className="feed-post-time">{work.minutes} хв читання</span>
      </Link>
      <footer className="feed-post-actions">
        <button
          type="button"
          aria-pressed={liked}
          onClick={() => {
            setLiked(!liked);
          }}
          className={liked ? 'is-on' : ''}
        >
          <Heart aria-hidden="true" size={18} /> <span>Подобається</span>
        </button>
        <Link to={`/works/${work.slug}`}>
          <MessageCircle aria-hidden="true" size={18} /> <span>Обговорити</span>
        </Link>
        <button
          type="button"
          aria-pressed={saved}
          onClick={() => {
            setSaved(!saved);
          }}
          className={saved ? 'is-on' : ''}
        >
          <Bookmark aria-hidden="true" size={18} /> <span>Зберегти</span>
        </button>
        <button
          type="button"
          aria-label="Поділитися"
          onClick={() => {
            const url = `${window.location.origin}/works/${work.slug}`;
            if (typeof navigator.share === 'function')
              void navigator.share({ title: work.title, url });
            else void navigator.clipboard.writeText(url);
          }}
        >
          <Share2 aria-hidden="true" size={18} />
        </button>
      </footer>
    </article>
  );
}

function ArchiveTile({ icon: Icon, label }: { icon: typeof BookOpen; label: string }) {
  return (
    <li className="feed-archive-tile">
      <Icon aria-hidden="true" size={24} />
      <span>{label}</span>
      <small>Незабаром</small>
    </li>
  );
}
