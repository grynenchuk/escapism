import './community.css';

import { useQuery } from '@tanstack/react-query';
import { MapPin, Plus } from 'lucide-react';
import { type CSSProperties, useState } from 'react';
import { Link } from 'react-router';

import { useCommunities } from '@/features/communities/api';
import { CommunityCard } from '@/features/communities/CommunityCard';
import { useEvents } from '@/features/events/api';
import { place } from '@/features/events/labels';
import { dayAndMonth } from '@/features/events/time';
import { UserBadge } from '@/features/economy/Cosmetics';
import { Avatar, hue } from '@/features/shell/AppShell';
import { type Post, useDiscussions } from '@/features/social/social';
import { NewStory } from '@/features/stories/NewStory';
import { byAuthor, StoryViewer } from '@/features/stories/StoryViewer';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { Empty, Listing } from '@/shared/components/Listing';
import { Skeleton } from '@/shared/components/Loader';
import { Masthead } from '@/shared/components/Masthead';
import { plural } from '@/shared/lib/plural';
import { plain } from '@/shared/lib/rich';

/*
 * The evening room of Escapism: a line from someone's text at the door, then stories, clubs, talks, the
 * bill of events and the voices of authors. Everything here comes from the API.
 */

type Work = components['schemas']['WorkCard'];

const LONGEST = 150;

/** The opening of a text as one saying. The API may cut it mid-word: it ends on a sentence or a word. */
function lineOf(work: Work): string {
  const text = work.excerpt.replace(/\s+/g, ' ').trim();
  if (text.length <= LONGEST && /[.?!»]$/.test(text)) return text;
  const start = text.slice(0, LONGEST);
  const stop = Math.max(...['. ', '? ', '! '].map((end) => start.lastIndexOf(end)));
  if (stop > 25) return start.slice(0, stop + 1);
  return `${start.slice(0, start.lastIndexOf(' ')).replace(/[\s,;:—–-]+$/, '')}…`;
}

/** The same line for everyone all day long, another one tomorrow. */
function ofTheDay(works: Work[]): Work | undefined {
  const spoken = works.filter((work) => work.excerpt.trim());
  return spoken[Math.floor(Date.now() / 86_400_000) % spoken.length];
}

/** What a talk is about: its topic, the quoted lines or the first words of the post. */
function subjectOf(post: Post): string {
  return post.title ?? post.topic ?? plain(post.quote ?? post.body);
}

export function CommunityPage() {
  const [composerOpen, setComposerOpen] = useState(false);
  const [viewing, setViewing] = useState<string | null>(null);
  const communities = useCommunities();
  const events = useEvents({ phase: 'upcoming' }, 4);
  const upcoming = events.data?.pages[0]?.items ?? [];
  const catalogue = useQuery({
    queryKey: ['catalogue', 'latest'],
    queryFn: () => unwrap(api.GET('/api/v1/works', { params: { query: { limit: 12 } } })),
  });
  const stories = useQuery({
    queryKey: ['stories'],
    queryFn: () => unwrap(api.GET('/api/v1/stories', { params: { query: { limit: 30 } } })),
  });
  const discussions = useDiscussions();
  const talks = discussions.data?.pages[0]?.items.slice(0, 5) ?? [];
  const works = catalogue.data?.items ?? [];
  const epigraph = ofTheDay(works);
  // One voice per author: their newest text that has a line to show.
  const voices = [
    ...new Map(
      works
        .filter((work) => work.excerpt.trim() && work.id !== epigraph?.id)
        .reverse()
        .map((work) => [work.author.slug, work]),
    ).values(),
  ].reverse();

  return (
    <div className="cm">
      <title>Спільнота · Escapism</title>
      <Masthead
        kicker="Спільнота"
        title={
          <>
            Читати разом — <em>тепліше.</em>
          </>
        }
        lead="Спільноти за інтересами, обговорення й літературні вечори. Знаходь своїх людей."
      />

      {epigraph ? (
        <figure className="cm-epigraph" style={{ '--h': hue(epigraph.slug) } as CSSProperties}>
          <blockquote>
            <p>{lineOf(epigraph)}</p>
          </blockquote>
          <figcaption>
            <span>Рядок дня</span>
            <Link to={`/works/${epigraph.slug}`}>
              {epigraph.author.alias}, «{epigraph.title}»
            </Link>
          </figcaption>
        </figure>
      ) : catalogue.isPending ? (
        // Keeps its place, so that nothing below moves when the line arrives.
        <div className="cm-epigraph" aria-hidden="true" style={{ '--h': 270 } as CSSProperties} />
      ) : null}

      <section className="cm-stories" aria-labelledby="stories-title" data-reveal>
        <header className="cm-head">
          <div>
            <h2 id="stories-title">Історії спільноти</h2>
            <p>Поділися твором на 24 години</p>
          </div>
        </header>
        <div className="cm-story-list">
          <button
            type="button"
            className="cm-story-add"
            onClick={() => {
              setComposerOpen(true);
            }}
          >
            <span className="cm-story-ring is-add">
              <Plus aria-hidden="true" size={22} />
            </span>
            <small>Твоя історія</small>
          </button>
          {byAuthor(stories.data ?? []).map((group) => {
            const story = group[0];
            if (!story) return null;
            return (
              <button
                key={story.author.slug}
                type="button"
                className="cm-story-item"
                onClick={() => {
                  setViewing(story.id);
                }}
                aria-label={`Історії автора ${story.author.alias}`}
              >
                <span
                  className="cm-story-ring"
                  style={{ '--h': hue(story.author.alias) } as CSSProperties}
                >
                  <Avatar
                    name={story.author.alias}
                    size="lg"
                    appearance={story.author.appearance}
                  />
                </span>
                <small>
                  {story.author.alias}
                  <UserBadge appearance={story.author.appearance} size={14} />
                </small>
              </button>
            );
          })}
          {stories.isError ? (
            <span className="cm-story-error">Історії не завантажились.</span>
          ) : null}
          {stories.isPending ? (
            <span className="cm-story-loading">Завантажуємо історії…</span>
          ) : null}
          {!stories.isPending && stories.data?.length === 0 ? (
            <span className="cm-story-empty">Тут з’являться історії про улюблені твори.</span>
          ) : null}
        </div>
      </section>

      {composerOpen ? (
        <NewStory
          onClose={() => {
            setComposerOpen(false);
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

      <section aria-labelledby="clubs-title" data-reveal>
        <header className="cm-head">
          <div>
            <h2 id="clubs-title">Спільноти</h2>
            <p>Кола, де читають одне одного</p>
          </div>
          <Link to="/communities/new" className="cm-ghost">
            <Plus aria-hidden="true" size={15} /> Створити
          </Link>
        </header>
        <Listing
          query={communities}
          className="cm-clubs"
          empty={
            <Empty title="Спільнот поки немає">
              <p>Створи першу й поклич людей.</p>
            </Empty>
          }
        >
          {(community) => <CommunityCard key={community.id} community={community} />}
        </Listing>
      </section>

      <div className="cm-grid">
        <section aria-labelledby="topics-title" data-reveal>
          <header className="cm-head">
            <div>
              <h2 id="topics-title">Розмови</h2>
              <p>Про що говорять просто зараз</p>
            </div>
            <Link to="/discussions" className="cm-ghost">
              Усі обговорення
            </Link>
          </header>
          {discussions.isPending ? <Skeleton variant="line" label="Завантажуємо розмови…" /> : null}
          {discussions.isError ? (
            <p className="cm-story-error" role="alert">
              Розмови не завантажились.{' '}
              <button
                type="button"
                className="underline"
                onClick={() => void discussions.refetch()}
              >
                Спробувати ще раз
              </button>
            </p>
          ) : null}
          {discussions.data && !talks.length ? (
            <p className="cm-quiet">
              Поки тихо. <Link to="/discussions?new=1">Почни першу розмову</Link>
            </p>
          ) : null}
          <ul className="cm-talks">
            {talks.map((post) => (
              <li key={post.id}>
                <Avatar name={post.author.alias} appearance={post.author.appearance} />
                <div>
                  <Link to={`/posts/${post.id}`} className="cm-talk-title">
                    {subjectOf(post)}
                  </Link>
                  <small>
                    {post.author.alias}
                    {post.work ? ` про «${post.work.title}»` : ''}
                    {post.reply_count
                      ? ` · ${String(post.reply_count)} ${plural(post.reply_count, 'відповідь', 'відповіді', 'відповідей')}`
                      : ''}
                  </small>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="events-title" data-reveal>
          <header className="cm-head">
            <div>
              <h2 id="events-title">Афіша</h2>
              <p>Найближчі літературні вечори</p>
            </div>
            <Link to="/events" className="cm-ghost">
              Усі події
            </Link>
          </header>
          {events.isPending ? <Skeleton variant="line" label="Завантажуємо події…" /> : null}
          {events.isError ? (
            <p className="cm-story-error" role="alert">
              Події не завантажились.{' '}
              <button type="button" className="underline" onClick={() => void events.refetch()}>
                Спробувати ще раз
              </button>
            </p>
          ) : null}
          {events.data && !upcoming.length ? (
            <p className="cm-quiet">Найближчих подій немає.</p>
          ) : null}
          <ul className="cm-events">
            {upcoming.map((event) => {
              const { day, month } = dayAndMonth(event.starts_at, event.timezone);
              return (
                <li key={event.id}>
                  <span className="cm-date">
                    <strong>{day}</strong>
                    <small>{month}</small>
                  </span>
                  <span>
                    <Link to={`/events/${event.slug}`}>
                      <strong>{event.title}</strong>
                    </Link>
                    <small>
                      <MapPin aria-hidden="true" size={12} /> {place(event)}
                    </small>
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      {voices.length ? (
        <section aria-labelledby="authors-title" data-reveal>
          <header className="cm-head">
            <div>
              <h2 id="authors-title">Голоси Escapism</h2>
              <p>Автори, почуті з першого рядка</p>
            </div>
            <Link to="/read" className="cm-ghost">
              Усі твори
            </Link>
          </header>
          <ul className="cm-voices">
            {voices.map((work) => (
              <li key={work.id}>
                <Link to={`/works/${work.slug}`} className="cm-voice-line">
                  {lineOf(work)}
                </Link>
                <Link to={`/authors/${work.author.slug}`} className="cm-voice-author">
                  <Avatar name={work.author.alias} size="sm" appearance={work.author.appearance} />
                  <span>
                    {work.author.alias}
                    <UserBadge appearance={work.author.appearance} size={14} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
