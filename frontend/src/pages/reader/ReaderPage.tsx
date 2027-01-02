import './reader.css';
import './home.css';

import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  BookOpen,
  Bookmark,
  Megaphone,
  type LucideIcon,
  MessageCircle,
  PenLine,
  Share2,
  Check,
} from 'lucide-react';
import { memo, useState } from 'react';
import { Link } from 'react-router';

import { RichPreview } from '@/shared/components/RichText';
import { MoreOnScroll } from '@/shared/components/MoreOnScroll';
import { Late } from '@/shared/components/Late';
import { Loader, Skeleton } from '@/shared/components/Loader';
import { ErrorState } from '@/shared/components/ErrorState';
import { authorLines, type Line } from '@/features/showcase/lines';
import { UserBadge } from '@/features/economy/Cosmetics';
import { useMe } from '@/features/auth/session';
import { TopAuthorsBlock, useTopAuthors } from '@/features/authors/TopAuthors';
import { useWeekAuthor } from '@/features/auction/api';
import { useContests } from '@/features/contests/api';
import { ContestBlock } from '@/features/contests/ContestBlock';
import { useHighlights } from '@/features/events/highlights';
import { HighlightStrip } from '@/features/events/HighlightStrip';
import { LikeHeart } from '@/features/works/LikeHeart';
import { useSeen } from '@/features/tracking/seen';
import { useWorkMarks } from '@/features/works/marks';
import { canPromote, promotePath, usePromoted } from '@/features/premium/api';
import { useDuels } from '@/features/duels/api';
import { LiveDuels } from '@/features/duels/LiveDuels';
import { PromotedShelf } from '@/features/premium/PromotedShelf';
import { OnlineNow, useOnline } from '@/features/shell/OnlineNow';
import { Avatar } from '@/features/shell/AppShell';
import { SpotlightBlock, useSpotlight } from '@/features/spotlight/SpotlightBlock';
import { awaited, useStories } from '@/features/stories/api';
import { StoryStrip } from '@/features/stories/StoryStrip';
import { EchoExplorer } from '@/features/workspaces/EchoExplorer';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { Picture } from '@/shared/components/Picture';
import { EXCERPTS } from '@/shared/content/excerpts';
import { shareLink } from '@/shared/lib/shareLink';

import { type Peek, WorkPeek } from './author/WorkPeek';
import { HomeHub } from './HomeHub';
import { DayCard, RecognisedShelf, TopShelf, WeekCard } from './Showcase';

type Work = components['schemas']['WorkCard'];
type FeedWork = components['schemas']['AuthorWorkCard'];

const PAGE = 8;

/** Answered, one way or another. */
const settled = (...asked: { isPending: boolean }[]) => asked.every((one) => !one.isPending);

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
  // Decided by the server; without an answer the page simply goes without these places.
  const showcase = useQuery({
    queryKey: ['showcase'],
    queryFn: () => unwrap(api.GET('/api/v1/showcase')),
  });
  // Asked for together with the rest: the strip itself appears, and would ask, only after it.
  const stories = useStories({}, Boolean(person));
  // The extras around the works: also asked for now, but the page does not wait for them.
  const extras = {
    above: settled(useOnline(), useHighlights(), useDuels(false), usePromoted(), useWeekAuthor()),
    beside: settled(useSpotlight(), useTopAuthors(5)),
  };
  useContests({}, 100);
  const { day, week, recognised, top } = showcase.data ?? {
    day: null,
    week: null,
    recognised: [],
    top: [],
  };
  // On a quiet day the work of the week takes the large place.
  const featured = day ?? week;
  // The work of the day is not repeated in the deck.
  const rest = works.filter((work) => work.id !== featured?.id);

  const [[hello, line]] = useState(() => greeting(new Date().getHours()));

  if (
    catalogue.isPending ||
    (showcase.isPending && showcase.failureCount === 0) ||
    awaited(stories)
  ) {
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
      <div className="rh">
        <div className="rh-main">
          <header className="rh-hello">
            <div className="rh-greeting">
              <div className="rh-welcome">
                <h1>
                  {hello}, {alias}!
                </h1>
                <p>{line}</p>
              </div>
              <div className="rh-stories">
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
              </div>
              <LineOfDay authors={authorLines(top)} />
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

          {featured ? (
            <DayCard
              work={featured}
              label={!day ? 'Твір тижня' : day.id === week?.id ? 'Твір дня і тижня' : 'Твір дня'}
            />
          ) : null}
          {day && week && day.id !== week.id ? <WeekCard work={week} /> : null}
          <Late ready={extras.above} className="rh-extras">
            <OnlineNow />
            <HighlightStrip />
            <LiveDuels />
          </Late>
          <RecognisedShelf items={recognised} />
          <TopShelf items={top} />

          <Late ready={extras.above} className="rh-extras">
            <PromotedShelf />
          </Late>

          <Stream featured={featured} />
        </div>

        <div className="rh-side">
          <ContestBlock signedIn compact />
          <HomeHub works={rest.length ? rest : works} />
          <Late ready={extras.beside} className="rh-extras">
            <SpotlightBlock />
            <TopAuthorsBlock />
          </Late>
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

/** New every day: a classic's lines one day, one of our best authors' the next. */
function LineOfDay({ authors }: { authors: Line[] }) {
  const [day] = useState(() => Math.floor(Date.now() / 86_400_000));
  const ours = day % 2 ? authors[Math.floor(day / 2) % authors.length] : undefined;
  const line: Line | undefined = ours ?? EXCERPTS[day % EXCERPTS.length];
  if (!line) return null;
  return (
    <figure className="rh-epigraph" aria-label="Рядки дня">
      <blockquote>{line.text}</blockquote>
      <figcaption>
        {line.author},{' '}
        {line.slug ? <Link to={`/works/${line.slug}`}>«{line.title}»</Link> : `«${line.title}»`}
      </figcaption>
    </figure>
  );
}

/** New works, all of them or of one rubric, a page at a time. */
function Stream({ featured }: { featured: Work | null }) {
  const [rubric, setRubric] = useState('');
  const [peek, setPeek] = useState<Peek | null>(null);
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
  // Shown above in the large place; within its own rubric it takes its place again.
  const items = all?.filter((work) => rubric || work.id !== featured?.id) ?? [];
  const rubrics = (categories.data ?? []).filter(
    (category) => !category.parent_id && category.work_count > 0,
  );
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
      {categories.isPending ? (
        <div className="rh-rubrics" aria-hidden="true">
          <button type="button" disabled>
            Усе
          </button>
        </div>
      ) : null}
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
      {works.isPending ? (
        <Skeleton variant="post" count={3} label="Гортаємо нові сторінки…" />
      ) : null}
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
          <Post key={work.id} work={work} onPeek={setPeek} />
        ))}
      </div>
      {peek ? (
        <WorkPeek
          peek={peek}
          works={items}
          state={undefined}
          showAuthor
          onClose={() => {
            setPeek(null);
          }}
        />
      ) : null}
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

/** A post in the feed. */
const Post = memo(function Post({
  work,
  onPeek,
}: {
  work: FeedWork;
  onPeek: (peek: Peek) => void;
}) {
  // The list brought the marks along, so the posts do not ask for them one by one.
  const { liked, saved, toggleLike, toggleSave } = useWorkMarks(work.slug, {
    liked: work.liked,
    saved: work.saved,
    reposted: work.reposted,
  });
  const likes = work.like_count - Number(work.liked) + Number(liked);
  const [burst, setBurst] = useState(false);
  const [copied, setCopied] = useState(false);
  const text = work.excerpt || work.summary;
  const seen = useSeen(work.id);
  return (
    <article ref={seen} className="rh-post">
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
        // A plain tap looks inside without leaving the feed; opening in a new tab still goes to the work.
        onClick={(event) => {
          if (event.ctrlKey || event.metaKey || event.shiftKey) return;
          event.preventDefault();
          onPeek({ work, talk: false });
        }}
      >
        <div>
          <h3>{work.title}</h3>
          {text ? (
            <p>
              <RichPreview text={text} />
            </p>
          ) : null}
        </div>
        <Picture src={work.cover_url} className="rh-post-picture" />
      </Link>
      <footer className="rh-post-actions">
        <button
          type="button"
          aria-pressed={liked}
          aria-label={`Подобається: ${String(likes)}`}
          title="Подобається"
          onClick={() => {
            setBurst(!liked);
            toggleLike();
          }}
          className={liked ? 'is-on' : ''}
        >
          <LikeHeart liked={liked} burst={burst} />
          {likes ? <span className="like-count">{likes}</span> : null}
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
            void shareLink(url, work.title).then((done) => {
              if (!done) return;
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
