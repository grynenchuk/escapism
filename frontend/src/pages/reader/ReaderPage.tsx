import './reader.css';
import './home.css';

import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  BookOpen,
  Bookmark,
  Heart,
  Megaphone,
  type LucideIcon,
  MessageCircle,
  PenLine,
  Share2,
  Star,
  Check,
} from 'lucide-react';
import { memo, useState } from 'react';
import { Link } from 'react-router';

import { MoreOnScroll } from '@/shared/components/MoreOnScroll';
import { Loader } from '@/shared/components/Loader';
import { ErrorState } from '@/shared/components/ErrorState';
import { UserBadge } from '@/features/economy/Cosmetics';
import { useMe } from '@/features/auth/session';
import { ContestBlock } from '@/features/contests/ContestBlock';
import { useWorkMarks } from '@/features/works/marks';
import { canPromote, promotePath } from '@/features/premium/api';
import { PromotedShelf } from '@/features/premium/PromotedShelf';
import { Avatar } from '@/features/shell/AppShell';
import { StoryStrip } from '@/features/stories/StoryStrip';
import { EchoExplorer } from '@/features/workspaces/EchoExplorer';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { Picture } from '@/shared/components/Picture';
import { EXCERPTS } from '@/shared/content/excerpts';

import { HomeHub } from './HomeHub';
import { Leaf } from './Leaf';

type Work = components['schemas']['WorkCard'];

const PAGE = 8;

/** The greeting and the line under it follow the hour. */
function greeting(hour: number): [string, string] {
  if (hour >= 5 && hour < 11) return ['Доброго ранку', 'Сторінка ще чиста, а чай гарячий.'];
  if (hour >= 11 && hour < 17)
    return ['Доброго дня', 'Знайди хвилину тиші між справами й рядками.'];
  if (hour >= 17 && hour < 23)
    return ['Доброго вечора', 'Засвіти лампу: увечері слова звучать ближче.'];
  return ['Доброї ночі', 'Місто спить, і тільки рядки не сплять.'];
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

export function ReaderPage() {
  const person = useMe().data;
  const alias = person?.alias ?? 'читачу';
  // Writing lives in /author, open only to people with work.create; others are not sent there.
  const canWrite = Boolean(person?.permissions.includes('work.create'));
  const catalogue = useQuery({
    queryKey: ['catalogue', 'latest'],
    queryFn: () => unwrap(api.GET('/api/v1/works', { params: { query: { limit: 12 } } })),
  });
  const works = catalogue.data?.items ?? [];
  const featured = works[0];
  // The work of the day is not repeated in the deck.
  const rest = works.filter((work) => work.id !== featured?.id);

  const [[hello, line]] = useState(() => greeting(new Date().getHours()));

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
      <StoryStrip>
        {canWrite ? (
          <Link to="/author" className="st-ring is-add">
            <span>
              <PenLine aria-hidden="true" size={22} />
            </span>
            <small>Твій допис</small>
          </Link>
        ) : null}
      </StoryStrip>

      <div className="rh">
        <div className="rh-main">
          <header className="rh-hello">
            <div className="rh-greeting">
              <div>
                <h1>
                  {hello}, {alias}!
                </h1>
                <p>{line}</p>
              </div>
              <LineOfDay />
            </div>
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
              {person && canPromote(person) ? (
                <Door
                  to={promotePath(person.slug)}
                  icon={Megaphone}
                  title="Просунути"
                  hint="Свій твір за Іскорки"
                />
              ) : null}
            </nav>
          </header>

          {featured ? <DayCard work={featured} /> : null}

          <PromotedShelf />

          <Stream featured={featured} />
        </div>

        <div className="rh-side">
          <ContestBlock signedIn compact />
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

/** Classic lines, new every day: an epigraph to the page. */
function LineOfDay() {
  const [day] = useState(() => Math.floor(Date.now() / 86_400_000));
  const line = EXCERPTS[day % EXCERPTS.length];
  if (!line) return null;
  return (
    <figure className="rh-epigraph" aria-label="Рядки дня">
      <blockquote>{line.text}</blockquote>
      <figcaption>
        {line.author}, «{line.title}»
      </figcaption>
    </figure>
  );
}

/** New works, all of them or of one rubric, a page at a time. */
function Stream({ featured }: { featured: Work | undefined }) {
  const [rubric, setRubric] = useState('');
  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: () => unwrap(api.GET('/api/v1/categories')),
  });
  // Only the new page is asked for and drawn: what is already on screen stays as it is.
  const works = useInfiniteQuery({
    queryKey: ['catalogue', 'home', rubric],
    queryFn: ({ pageParam }) =>
      unwrap(
        api.GET('/api/v1/works', {
          params: {
            query: { limit: PAGE, offset: pageParam, ...(rubric ? { category_id: rubric } : {}) },
          },
        }),
      ),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((count, page) => count + page.items.length, 0);
      return last.items.length && loaded < last.total ? loaded : undefined;
    },
    placeholderData: keepPreviousData,
  });
  const loaded = works.data?.pages.flatMap((page) => page.items);
  // A work published while one reads shifts the pages by one; it is not shown twice.
  const all = loaded?.filter(
    (work, at) => loaded.findIndex((other) => other.id === work.id) === at,
  );
  // Shown above as the work of the day; within its own rubric it takes its place again.
  const items = all?.filter((work) => rubric || work.id !== featured?.id) ?? [];
  const rubrics = (categories.data ?? []).filter((category) => category.work_count > 0);
  return (
    <section id="feed" className="rh-stream" aria-labelledby="stream-title">
      <header className="rh-head">
        <h2 id="stream-title">
          Нові твори <em>щойно з-під пера</em>
        </h2>
        <Link to="/read" className="feed-more-link">
          Усі твори <ArrowRight aria-hidden="true" size={14} />
        </Link>
      </header>
      {rubrics.length > 1 ? (
        <div className="rh-rubrics" role="group" aria-label="Рубрики">
          {[{ id: '', label: 'Усе' }, ...rubrics].map(({ id, label }) => (
            <button
              key={id}
              type="button"
              aria-pressed={rubric === id}
              onClick={() => {
                setRubric(id);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      ) : null}
      {works.isPending ? <Loader label="Гортаємо нові сторінки…" /> : null}
      {works.isError ? (
        <ErrorState compact title="Твори не завантажились" onRetry={() => void works.refetch()} />
      ) : null}
      {all && !items.length ? (
        <p className="rh-quiet">
          Тут поки чистий аркуш. Нові твори з’являться, щойно їх опублікують.
        </p>
      ) : null}
      <div className="rh-posts" aria-busy={works.isPlaceholderData}>
        {items.map((work) => (
          <Post key={work.id} work={work} />
        ))}
      </div>
      {works.hasNextPage ? (
        <MoreOnScroll
          busy={works.isFetchingNextPage}
          failed={works.isFetchNextPageError}
          onMore={works.fetchNextPage}
        />
      ) : null}
    </section>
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

/** A post in the feed. */
const Post = memo(function Post({ work }: { work: Work }) {
  const { liked, saved, toggleLike, toggleSave } = useWorkMarks(work.slug);
  const [copied, setCopied] = useState(false);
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
      <Link
        to={`/works/${work.slug}`}
        className={`rh-post-body ${work.cover_url ? 'has-picture' : ''}`}
      >
        <div>
          <h3>{work.title}</h3>
          {text ? <p>{text}</p> : null}
        </div>
        <Picture src={work.cover_url} className="rh-post-picture" />
      </Link>
      <footer className="rh-post-actions">
        <button
          type="button"
          aria-pressed={liked}
          aria-label="Подобається"
          onClick={toggleLike}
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
          onClick={toggleSave}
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
            else
              void navigator.clipboard.writeText(url).then(() => {
                setCopied(true);
                window.setTimeout(() => {
                  setCopied(false);
                }, 1600);
              });
          }}
        >
          {copied ? (
            <Check aria-hidden="true" size={18} className="is-done-mark" />
          ) : (
            <Share2 aria-hidden="true" size={18} />
          )}
        </button>
        <span role="status" className="sr-only">
          {copied ? 'Посилання скопійовано' : ''}
        </span>
      </footer>
    </article>
  );
});
