import './community.css';

import { useQuery } from '@tanstack/react-query';
import { CalendarDays, Feather, Flame, MapPin, MessagesSquare, Plus, Library } from 'lucide-react';
import { type CSSProperties, useState } from 'react';
import { Link } from 'react-router';

import { useCommunities } from '@/features/communities/api';
import { COMMUNITY_GRID, CommunityCard } from '@/features/communities/CommunityCard';
import { useEvents } from '@/features/events/api';
import { place } from '@/features/events/labels';
import { dayAndMonth } from '@/features/events/time';
import { UserBadge } from '@/features/economy/Cosmetics';
import { Avatar, hue } from '@/features/shell/AppShell';
import { NewStory } from '@/features/stories/NewStory';
import { byAuthor, StoryViewer } from '@/features/stories/StoryViewer';
import { api, unwrap } from '@/shared/api/client';
import { Empty, Listing } from '@/shared/components/Listing';
import { Skeleton } from '@/shared/components/Loader';
import { Masthead } from '@/shared/components/Masthead';

/*
 * Stories, communities and events come from the API. The discussions block is still sample content.
 */

const TOPICS = [
  {
    title: 'Що читаємо взимку? Ваші списки',
    club: 'Літературна кав’ярня',
    replies: 42,
    hot: true,
    who: 'Ірина Сад',
  },
  {
    title: 'Як не кинути роман на третьому розділі',
    club: 'Майстерня прози',
    replies: 31,
    hot: true,
    who: 'Остап Лист',
  },
  {
    title: 'Сучасна поезія: хто ваш відкриття року?',
    club: 'Клуб верлібру',
    replies: 18,
    who: 'Тарас Бук',
  },
  {
    title: 'Мапа світу: малюєте до чи після тексту?',
    club: 'Світотворці',
    replies: 12,
    who: 'Марта Вітер',
  },
];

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
  const authors = [
    ...new Map(
      (catalogue.data?.items ?? []).map((work) => [work.author.slug, work.author]),
    ).values(),
  ];

  return (
    <div className="cm">
      <Masthead
        kicker="Спільнота"
        title={
          <>
            Читати разом — <em>тепліше.</em>
          </>
        }
        lead="Спільноти за інтересами, обговорення й літературні вечори. Знаходь своїх людей."
      />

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
          <h2 id="clubs-title">Спільноти</h2>
          <Link to="/communities/new" className="cm-ghost">
            <Plus aria-hidden="true" size={15} /> Створити
          </Link>
        </header>
        <Listing
          query={communities}
          className={COMMUNITY_GRID}
          empty={
            <Empty title="Спільнот поки немає">
              <p>Створіть першу й покличте людей.</p>
            </Empty>
          }
        >
          {(community) => <CommunityCard key={community.id} community={community} />}
        </Listing>
      </section>

      <div className="cm-grid">
        <section className="cm-panel" aria-labelledby="topics-title" data-reveal>
          <header className="cm-head">
            <h2 id="topics-title">
              <MessagesSquare aria-hidden="true" size={18} /> Обговорення
            </h2>
            <p className="cm-sample">Зразок</p>
          </header>
          <ul className="cm-topics">
            {TOPICS.map((topic) => (
              <li key={topic.title}>
                <Avatar name={topic.who} size="sm" />
                <span>
                  <strong>
                    {topic.hot ? <Flame aria-hidden="true" size={14} className="cm-hot" /> : null}
                    {topic.title}
                  </strong>
                  <small>
                    {topic.who} · {topic.club}
                  </small>
                </span>
                <span className="cm-replies">{topic.replies}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="cm-panel" aria-labelledby="events-title" data-reveal>
          <header className="cm-head">
            <h2 id="events-title">
              <CalendarDays aria-hidden="true" size={18} /> Події
            </h2>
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
            <p className="cm-sample">Найближчих подій немає.</p>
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

      {authors.length ? (
        <section className="cm-panel" aria-labelledby="authors-title" data-reveal>
          <header className="cm-head">
            <h2 id="authors-title">
              <Feather aria-hidden="true" size={18} /> Автори Escapism
            </h2>
            <Link to="/read" className="cm-ghost">
              <Library aria-hidden="true" size={15} /> Усі твори
            </Link>
          </header>
          <ul className="cm-authors">
            {authors.map((author, at) => (
              <li key={author.slug} style={{ '--i': at } as CSSProperties}>
                <Link to={`/authors/${author.slug}`}>
                  <Avatar name={author.alias} size="lg" appearance={author.appearance} />
                  <span>
                    {author.alias}
                    <UserBadge appearance={author.appearance} size={14} />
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
