import './reader.css';

import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  Bookmark,
  Heart,
  MessageCircle,
  PenLine,
  Plus,
  Share2,
  Telescope,
  Star,
} from 'lucide-react';
import { type CSSProperties, type PointerEvent, useState } from 'react';
import { Link } from 'react-router';

import { Loader } from '@/shared/components/Loader';
import { ErrorState } from '@/shared/components/ErrorState';
import { UserBadge } from '@/features/economy/Cosmetics';
import { useMe } from '@/features/auth/session';
import { ContestBlock } from '@/features/contests/ContestBlock';
import { Avatar, hue } from '@/features/shell/AppShell';
import { NewStory } from '@/features/stories/NewStory';
import { byAuthor, StoryViewer } from '@/features/stories/StoryViewer';
import { EchoExplorer } from '@/features/workspaces/EchoExplorer';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { useCycle } from '@/shared/motion';
import { coverImage } from '@/shared/lib/coverImage';

import { HomeHub } from './HomeHub';

const WORDS = ['історії.', 'світи.', 'вірші.', 'мрії.', 'голоси.'];

type Work = components['schemas']['WorkCard'];

function ago(date: string): string {
  const hours = Math.max(1, Math.round((Date.now() - new Date(date).getTime()) / 3_600_000));
  if (hours < 24) return `${String(hours)} год тому`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${String(days)} дн тому`;
  return new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'short' }).format(
    new Date(date),
  );
}

export function ReaderPage() {
  const person = useMe().data;
  const alias = person?.alias ?? 'читачу';
  // Writing lives in /author, open only to people with work.create; others are not sent there.
  const canWrite = Boolean(person?.permissions.includes('work.create'));
  const catalogue = useQuery({
    queryKey: ['catalogue', 'latest'],
    queryFn: () => unwrap(api.GET('/api/v1/works', { params: { query: { limit: 12 } } })),
  });
  const stories = useQuery({
    queryKey: ['stories'],
    queryFn: () => unwrap(api.GET('/api/v1/stories', { params: { query: { limit: 30 } } })),
  });
  const [viewing, setViewing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const works = catalogue.data?.items ?? [];
  const featured = works[0];
  // The work of the day is not repeated as the first post or the first card in the deck.
  const rest = works.filter((work) => work.id !== featured?.id);
  const authors = [...new Map(works.map((work) => [work.author.slug, work.author])).values()];
  const word = useCycle(WORDS);

  if (catalogue.isPending) {
    return (
      <div className="feed-page reader-home-state">
        <Loader full label="Збираємо твою стрічку…" />
      </div>
    );
  }

  if (catalogue.isError) {
    return (
      <div className="feed-page reader-home-state">
        <ErrorState
          title="Не вдалося завантажити розділ «Читати»"
          text="Перевір з’єднання й спробуй ще раз."
          onRetry={() => void catalogue.refetch()}
        />
      </div>
    );
  }

  return (
    <div className="feed-page">
      <section className="feed-stories" aria-label="Історії">
        <button
          type="button"
          className="feed-story feed-story-new"
          onClick={() => {
            setAdding(true);
          }}
        >
          <span className="feed-story-ring">
            <Plus aria-hidden="true" size={22} />
          </span>
          <span>Твоя історія</span>
        </button>
        {canWrite ? (
          <Link to="/author" className="feed-story feed-story-new">
            <span className="feed-story-ring">
              <PenLine aria-hidden="true" size={22} />
            </span>
            <span>Твій допис</span>
          </Link>
        ) : null}
        {byAuthor(stories.data ?? []).map((group) => {
          const story = group[0];
          if (!story) return null;
          return (
            <button
              key={story.author.slug}
              type="button"
              className="feed-story"
              aria-label={`Історії автора ${story.author.alias}`}
              onClick={() => {
                setViewing(story.id);
              }}
            >
              <span className="feed-story-ring">
                <Avatar name={story.author.alias} size="lg" appearance={story.author.appearance} />
              </span>
              <span>
                {story.author.alias}
                <UserBadge appearance={story.author.appearance} size={14} />
              </span>
            </button>
          );
        })}
      </section>
      {adding ? (
        <NewStory
          onClose={() => {
            setAdding(false);
          }}
        />
      ) : null}
      {viewing ? (
        <StoryViewer
          stories={stories.data ?? []}
          start={viewing}
          onClose={() => {
            setViewing(null);
          }}
        />
      ) : null}

      <section className="feed-hero" aria-labelledby="feed-title">
        <div className="feed-hero-copy">
          <p className="feed-hello">Привіт, {alias}!</p>
          <h1 id="feed-title" aria-label={`Твій простір. Твої ${word}`}>
            <span className="feed-word" style={{ '--i': 0 } as CSSProperties}>
              Твій
            </span>{' '}
            <span className="feed-word" style={{ '--i': 1 } as CSSProperties}>
              простір.
            </span>
            <br />
            <span className="feed-word" style={{ '--i': 2 } as CSSProperties}>
              Твої
            </span>{' '}
            <span className="feed-rotor">
              <em key={word}>{word}</em>
            </span>
          </h1>
          {works.length ? (
            <p className="feed-lead">
              У стрічці {works.length} свіжих текстів від {authors.length}{' '}
              {authors.length === 1 ? 'автора' : 'авторів'}.
            </p>
          ) : null}
          <div className="feed-hero-actions">
            <a href="#feed" className="feed-pill">
              Читати далі <ArrowRight aria-hidden="true" size={16} />
            </a>
            <Link to="/discover" className="feed-link">
              <Telescope aria-hidden="true" size={16} /> Знайти текст до душі
            </Link>
          </div>
        </div>
        {featured ? <DayCard work={featured} /> : null}
      </section>

      <ContestBlock signedIn />

      <HomeHub works={rest.length ? rest : works} me={alias === 'читачу' ? 'Ти' : alias} />

      <div className="feed-grid" data-reveal>
        <section id="feed" className="feed-panel feed-stream" aria-labelledby="stream-title">
          <PanelHead id="stream-title" title="Твоя літературна стрічка" to="/read" />
          {works.length === 0 ? (
            <p className="feed-quiet">
              Стрічка оживе, щойно автори почнуть публікувати в новому Escapism.
            </p>
          ) : null}
          <div className="feed-posts">
            {rest.slice(0, 6).map((work, at) => (
              <Post key={work.id} work={work} big={at === 0} index={at} />
            ))}
          </div>
        </section>

        <div id="echo" className="feed-panel feed-echo">
          {works.length ? <EchoExplorer works={works} /> : null}
        </div>
      </div>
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
          <Avatar name={work.author.alias} size="sm" appearance={work.author.appearance} />{' '}
          {work.author.alias}
          <UserBadge appearance={work.author.appearance} />
        </p>
        <Link to={`/works/${work.slug}`} className="feed-ghost">
          Читати <ArrowRight aria-hidden="true" size={15} />
        </Link>
      </div>
      <span className="feed-cover-stage" onPointerMove={tilt} onPointerLeave={untilt}>
        <span
          className={`feed-cover ${work.cover_url ? 'has-picture' : ''}`}
          style={{ '--h': hue(work.title), ...coverImage(work.cover_url) } as CSSProperties}
        >
          <span>{work.title}</span>
        </span>
      </span>
    </aside>
  );
}

/** The cover leans towards the pointer, like a book picked up from the shelf. */
function tilt(event: PointerEvent<HTMLElement>) {
  const box = event.currentTarget.getBoundingClientRect();
  const x = (event.clientX - box.left) / box.width - 0.5;
  const y = (event.clientY - box.top) / box.height - 0.5;
  event.currentTarget.style.setProperty('--rx', `${String(-y * 18)}deg`);
  event.currentTarget.style.setProperty('--ry', `${String(x * 22)}deg`);
}
function untilt(event: PointerEvent<HTMLElement>) {
  event.currentTarget.style.removeProperty('--rx');
  event.currentTarget.style.removeProperty('--ry');
}

/** A post in the feed: likes and saves are kept on this device until the backend learns them. */
function Post({ work, big, index }: { work: Work; big: boolean; index: number }) {
  const [liked, setLiked] = useState(false);
  const [saved, setSaved] = useState(false);
  const text = work.excerpt || work.summary;
  return (
    <article
      className={`feed-post ${big ? 'feed-post-big' : ''}`}
      data-reveal
      style={{ '--i': index } as CSSProperties}
    >
      <header className="feed-post-head">
        <Avatar name={work.author.alias} size="sm" appearance={work.author.appearance} />
        <div>
          <Link to={`/authors/${work.author.slug}`} className="feed-post-author">
            {work.author.alias}
            <UserBadge appearance={work.author.appearance} />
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
          aria-label="Подобається"
          onClick={() => {
            setLiked(!liked);
          }}
          className={liked ? 'is-on' : ''}
        >
          <span className="feed-heart">
            <Heart aria-hidden="true" size={18} fill={liked ? 'currentColor' : 'none'} />
          </span>{' '}
          <span>Подобається</span>
        </button>
        <Link to={`/works/${work.slug}`} aria-label="Обговорити">
          <MessageCircle aria-hidden="true" size={18} /> <span>Обговорити</span>
        </Link>
        <button
          type="button"
          aria-pressed={saved}
          aria-label="Зберегти"
          onClick={() => {
            setSaved(!saved);
          }}
          className={saved ? 'is-on' : ''}
        >
          <Bookmark aria-hidden="true" size={18} fill={saved ? 'currentColor' : 'none'} />{' '}
          <span>Зберегти</span>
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
