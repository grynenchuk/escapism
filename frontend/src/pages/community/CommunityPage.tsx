import './community.css';

import { useQuery } from '@tanstack/react-query';
import { MapPin, Plus } from 'lucide-react';
import { type CSSProperties, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import { useMe } from '@/features/auth/session';
import {
  type CommunitySort,
  useCommunities,
  useCommunityCategories,
} from '@/features/communities/api';
import { CommunityCard } from '@/features/communities/CommunityCard';
import { useEvents } from '@/features/events/api';
import { place } from '@/features/events/labels';
import { dayAndMonth } from '@/features/events/time';
import { UserBadge } from '@/features/economy/Cosmetics';
import { Avatar, hue } from '@/features/shell/AppShell';
import { type Post, useDiscussions } from '@/features/social/social';
import { StoryStrip } from '@/features/stories/StoryStrip';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { SelectField } from '@/shared/components/Field';
import { Empty, Listing } from '@/shared/components/Listing';
import { Skeleton } from '@/shared/components/Loader';
import { Masthead } from '@/shared/components/Masthead';
import { SearchField } from '@/shared/components/SearchField';
import { plural } from '@/shared/lib/plural';
import { plain } from '@/shared/lib/rich';
import { searchTerm } from '@/shared/lib/search';
import { usePersisted } from '@/shared/lib/usePersisted';

/*
 * The evening room of Escapism: a line from someone's text at the door, then stories, clubs, talks, the
 * bill of events and the voices of authors. Everything here comes from the API.
 */

type Work = components['schemas']['WorkCard'];

const LONGEST = 150;

const ORDERS: [CommunitySort, string][] = [
  ['members', 'Найбільше учасників'],
  ['newest', 'Спершу нові'],
  ['name', 'За назвою'],
  ['joined', 'Коли я приєднався(-лась)'],
];

/** The opening of a text as one saying. The API may cut it mid-word: it ends on a sentence or a word. */
function lineOf(work: Work): string {
  const text = plain(work.excerpt).replace(/\s+/g, ' ').trim();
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
  // The filter is kept in the address: back from a club shows the same list.
  const [params, setParams] = useSearchParams();
  const [typed, setTyped] = useState(() => params.get('q') ?? '');
  const q = searchTerm(params.get('q') ?? '');
  const category = params.get('category') ?? '';
  const signedIn = Boolean(useMe().data);
  const mine = signedIn && params.get('clubs') === 'mine';
  const filtered = Boolean(q || category || mine);
  // A habit rather than a filter: kept in this browser. When one joined is known only for one's own.
  const [chosen, setChosen] = usePersisted<CommunitySort>('communities-order', 'members');
  const orders = ORDERS.filter(([id]) => mine || id !== 'joined');
  const sort = orders.find(([id]) => id === chosen)?.[0] ?? 'members';
  const narrow = (name: string, value: string) => {
    setParams(
      (before) => {
        const next = new URLSearchParams(before);
        if (value) next.set(name, value);
        else next.delete(name);
        return next;
      },
      { replace: true, preventScrollReset: true },
    );
  };
  // The search waits for a short pause in typing, so that each letter does not send a request.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setParams(
        (before) => {
          const next = new URLSearchParams(before);
          if (typed.trim()) next.set('q', typed.trim());
          else next.delete('q');
          return next;
        },
        { replace: true, preventScrollReset: true },
      );
    }, 250);
    return () => {
      window.clearTimeout(timer);
    };
  }, [typed, setParams]);
  const categories = useCommunityCategories().data ?? [];
  const communities = useCommunities({
    ...(q ? { q } : {}),
    ...(category ? { category } : {}),
    ...(mine ? { mine } : {}),
    sort,
  });
  const events = useEvents({ phase: 'upcoming' }, 4);
  const upcoming = events.data?.pages[0]?.items ?? [];
  const catalogue = useQuery({
    queryKey: ['catalogue', 'latest'],
    queryFn: () => unwrap(api.GET('/api/v1/works', { params: { query: { limit: 12 } } })),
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
            <p>Поділися твором в історії</p>
          </div>
        </header>
        <StoryStrip />
      </section>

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
        <div className="cm-filter">
          <SearchField
            label="Знайти спільноту"
            placeholder="Назва спільноти"
            value={typed}
            onChange={setTyped}
          />
          {categories.length ? (
            <SelectField
              label="Категорія"
              value={category}
              onChange={(event) => {
                narrow('category', event.target.value);
              }}
            >
              <option value="">Усі категорії</option>
              {categories.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </SelectField>
          ) : null}
          <SelectField
            label="Порядок"
            value={sort}
            onChange={(event) => {
              setChosen(event.target.value as CommunitySort);
            }}
          >
            {orders.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </SelectField>
          {signedIn ? (
            <div role="group" aria-label="Чиї спільноти" className="segmented">
              {[false, true].map((own) => (
                <button
                  key={String(own)}
                  type="button"
                  aria-pressed={mine === own}
                  onClick={() => {
                    narrow('clubs', own ? 'mine' : '');
                  }}
                >
                  {own ? 'Мої' : 'Усі'}
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <Listing
          query={communities}
          className="cm-clubs"
          cover="h-46"
          empty={
            filtered ? (
              <Empty title="Нічого не знайшли">
                <p>Спробуй іншу назву або категорію.</p>
              </Empty>
            ) : (
              <Empty title="Спільнот поки немає">
                <p>Створи першу й поклич людей.</p>
              </Empty>
            )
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
            <Link to="/discussions?view=new" className="cm-ghost">
              Усі обговорення
            </Link>
          </header>
          {discussions.isPending ? <Skeleton variant="row" label="Завантажуємо розмови…" /> : null}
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
                    <UserBadge appearance={post.author.appearance} size={14} />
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
          {events.isPending ? <Skeleton variant="date" label="Завантажуємо події…" /> : null}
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
            <Link to="/top-authors" className="cm-ghost">
              Топ 100 авторів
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
