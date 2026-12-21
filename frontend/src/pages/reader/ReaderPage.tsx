import './reader.css';
import './home.css';

import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  BookOpen,
  Bookmark,
  Heart,
  type LucideIcon,
  MessageCircle,
  PenLine,
  Plus,
  Share2,
  Star,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';

import { Loader } from '@/shared/components/Loader';
import { ErrorState } from '@/shared/components/ErrorState';
import { UserBadge } from '@/features/economy/Cosmetics';
import { useMe } from '@/features/auth/session';
import { ContestBlock } from '@/features/contests/ContestBlock';
import { Avatar } from '@/features/shell/AppShell';
import { NewStory } from '@/features/stories/NewStory';
import { byAuthor, StoryViewer } from '@/features/stories/StoryViewer';
import { EchoExplorer } from '@/features/workspaces/EchoExplorer';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { Picture } from '@/shared/components/Picture';

import { HomeHub } from './HomeHub';
import { Leaf } from './Leaf';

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
  // The work of the day is not repeated in the feed or in the deck.
  const rest = works.filter((work) => work.id !== featured?.id);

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

      <div className="rh">
        <div className="rh-main">
          <header className="rh-hello">
            <h1>Привіт, {alias}!</h1>
            <p>Почитай щось нове, запиши думку або поговори про прочитане.</p>
            <nav className="rh-doors" aria-label="З чого почати">
              <Door to="/read" icon={BookOpen} title="Читати" hint="Усі твори за рубриками" />
              {canWrite ? (
                <Door to="/author" icon={PenLine} title="Писати" hint="Чернетки й нові твори" />
              ) : null}
              <Door
                to="/discussions"
                icon={MessageCircle}
                title="Говорити"
                hint="Обговорення з читачами"
              />
            </nav>
          </header>

          {featured ? <DayCard work={featured} /> : null}

          <section id="feed" className="rh-stream" aria-labelledby="stream-title">
            <header className="rh-head">
              <h2 id="stream-title">Нове у стрічці</h2>
              <Link to="/read" className="feed-more-link">
                Усі твори <ArrowRight aria-hidden="true" size={14} />
              </Link>
            </header>
            {rest.length === 0 ? (
              <p className="rh-quiet">Стрічка оживе, щойно автори опублікують нові твори.</p>
            ) : null}
            {rest.slice(0, 8).map((work) => (
              <Post key={work.id} work={work} />
            ))}
          </section>
        </div>

        <div className="rh-side">
          <ContestBlock signedIn />
          <HomeHub works={rest.length ? rest : works} me={alias === 'читачу' ? 'Ти' : alias} />
        </div>
      </div>

      {works.length ? (
        <div className="rh-echo">
          <EchoExplorer works={works} />
        </div>
      ) : null}
    </div>
  );
}

function Door({
  to,
  icon: Icon,
  title,
  hint,
}: {
  to: string;
  icon: LucideIcon;
  title: string;
  hint: string;
}) {
  return (
    <Link to={to} className="rh-door">
      <Icon aria-hidden="true" size={22} />
      <span>
        <strong>{title}</strong>
        <small>{hint}</small>
      </span>
    </Link>
  );
}

function DayCard({ work }: { work: Work }) {
  const text = work.summary || work.excerpt;
  return (
    <article className="rh-day" aria-label="Твір дня">
      <Leaf work={work} className="rh-day-leaf" />
      <div className="rh-day-text">
        <p className="rh-day-label">
          <Star aria-hidden="true" size={15} /> Твір дня
        </p>
        <h2>
          <Link to={`/works/${work.slug}`} className="rh-cover-link">
            {work.title}
          </Link>
        </h2>
        {text ? <p className="rh-day-opening">{text}</p> : null}
        <p className="rh-day-author">
          <Avatar name={work.author.alias} size="sm" appearance={work.author.appearance} />
          <Link to={`/authors/${work.author.slug}`}>{work.author.alias}</Link>
          <UserBadge appearance={work.author.appearance} />
          <span>· {work.minutes} хв</span>
        </p>
      </div>
    </article>
  );
}

/** A post in the feed: likes and saves are kept on this device until the backend learns them. */
function Post({ work }: { work: Work }) {
  const [liked, setLiked] = useState(false);
  const [saved, setSaved] = useState(false);
  const text = work.excerpt || work.summary;
  return (
    <article className="rh-post">
      <header className="rh-post-head">
        <Avatar name={work.author.alias} size="md" appearance={work.author.appearance} />
        <div>
          <Link to={`/authors/${work.author.slug}`} className="rh-post-author">
            {work.author.alias}
            <UserBadge appearance={work.author.appearance} />
          </Link>
          <span className="rh-post-meta">
            {work.category?.label ?? 'Новий твір'} · {ago(work.published_at)} · {work.minutes} хв
            читання
          </span>
        </div>
      </header>
      <Link to={`/works/${work.slug}`} className="rh-post-body">
        <Picture src={work.cover_url} className="rh-post-picture" />
        <h3>{work.title}</h3>
        {text ? <p>{text}</p> : null}
      </Link>
      <footer className="rh-post-actions">
        <button
          type="button"
          aria-pressed={liked}
          aria-label="Подобається"
          onClick={() => {
            setLiked(!liked);
          }}
          className={liked ? 'is-on' : ''}
        >
          <Heart aria-hidden="true" size={18} fill={liked ? 'currentColor' : 'none'} />{' '}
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
