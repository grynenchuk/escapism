import './community.css';

import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarDays,
  Check,
  Clock3,
  Feather,
  Flame,
  MapPin,
  MessagesSquare,
  Plus,
  Send,
  Sparkles,
  UsersRound,
  X,
} from 'lucide-react';
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import type { components } from '@/shared/api/schema';
import { UserBadge } from '@/features/economy/Cosmetics';
import { Avatar, hue } from '@/features/shell/AppShell';
import { api, unwrap } from '@/shared/api/client';
import { Skeleton } from '@/shared/components/Loader';
import { SearchField } from '@/shared/components/SearchField';
import { useReveal } from '@/shared/motion/useReveal';
import { smooth } from '@/shared/lib/smooth';

/*
 * Story shares are saved by the API for 24 hours. Clubs, discussions and events remain sample content;
 * joining a club is remembered on this device only.
 */

const CLUBS = [
  {
    id: 'cafe',
    name: 'Літературна кав’ярня',
    about: 'Розмови про прочитане за чашкою кави',
    members: 128,
    tag: 'Читання',
  },
  {
    id: 'verse',
    name: 'Клуб верлібру',
    about: 'Поезія без рими, але з серцем',
    members: 64,
    tag: 'Поезія',
  },
  {
    id: 'prose',
    name: 'Майстерня прози',
    about: 'Розбираємо тексти одне одного чесно й дбайливо',
    members: 92,
    tag: 'Проза',
  },
  {
    id: 'fantasy',
    name: 'Світотворці',
    about: 'Фентезі, міфи й вигадані мапи',
    members: 77,
    tag: 'Фентезі',
  },
];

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

const EVENTS = [
  { day: '18', month: 'груд', title: 'Вечір верлібру онлайн', place: 'Онлайн · 19:00' },
  { day: '21', month: 'груд', title: 'Зимові читання в Києві', place: 'Дім культури · 17:00' },
  {
    day: '27',
    month: 'груд',
    title: 'Новорічний марафон мініатюр',
    place: 'Escapism · увесь день',
  },
];

const JOIN_KEY = 'escapism.joined-clubs';
type Story = components['schemas']['StoryOut'];
type Work = components['schemas']['WorkCard'];

export function CommunityPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const [composerOpen, setComposerOpen] = useState(false);
  const [selectedWork, setSelectedWork] = useState('');
  const [workSearch, setWorkSearch] = useState('');
  const [caption, setCaption] = useState('');
  const [viewing, setViewing] = useState<Story | null>(null);
  const [joined, setJoined] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(JOIN_KEY) ?? '[]') as string[];
    } catch {
      return [];
    }
  });
  const catalogue = useQuery({
    queryKey: ['catalogue', 'latest'],
    queryFn: () => unwrap(api.GET('/api/v1/works', { params: { query: { limit: 12 } } })),
  });
  const stories = useQuery({
    queryKey: ['stories'],
    queryFn: () => unwrap(api.GET('/api/v1/stories', { params: { query: { limit: 30 } } })),
  });
  const storyWorks = useQuery({
    queryKey: ['catalogue', 'story-picker', workSearch.trim()],
    queryFn: () =>
      unwrap(api.GET('/api/v1/works', { params: { query: { q: workSearch.trim(), limit: 50 } } })),
    // The old list stays while the next one loads, so the dialog does not jump on each letter.
    placeholderData: keepPreviousData,
  });
  const shareSlug = searchParams.get('share');
  const selectedWorkQuery = useQuery({
    queryKey: ['work', 'story-picker', selectedWork],
    queryFn: () =>
      unwrap(api.GET('/api/v1/works/{slug}', { params: { path: { slug: selectedWork } } })),
    enabled: Boolean(selectedWork),
  });
  // ?share= opens the composer with that work picked (adjusted while rendering, not in an effect).
  const [sharedSeen, setSharedSeen] = useState<string | null>(null);
  if (shareSlug && shareSlug !== sharedSeen) {
    setSharedSeen(shareSlug);
    setSelectedWork(shareSlug);
    setComposerOpen(true);
  }
  const createStory = useMutation({
    mutationFn: (body: { work_slug: string; caption: string }) =>
      unwrap(api.POST('/api/v1/stories', { body })),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['stories'] });
      setComposerOpen(false);
      setCaption('');
      setSearchParams({}, { replace: true });
    },
  });
  const deleteStory = useMutation({
    mutationFn: (storyId: string) =>
      unwrap(api.DELETE('/api/v1/stories/{story_id}', { params: { path: { story_id: storyId } } })),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['stories'] });
      setViewing(null);
    },
  });
  const authors = [
    ...new Map(
      (catalogue.data?.items ?? []).map((work) => [work.author.slug, work.author]),
    ).values(),
  ];
  const page = useReveal<HTMLDivElement>([authors.length]);

  const toggle = (id: string) => {
    const next = joined.includes(id) ? joined.filter((value) => value !== id) : [...joined, id];
    setJoined(next);
    localStorage.setItem(JOIN_KEY, JSON.stringify(next));
  };

  return (
    <div ref={page} className="cm">
      <section className="cm-hero">
        <span className="cm-orbit" aria-hidden="true">
          {CLUBS.map((club, at) => (
            <span key={club.id} style={{ '--i': at, '--h': hue(club.name) } as CSSProperties}>
              {club.name[0]}
            </span>
          ))}
        </span>
        <p className="cm-kicker">
          <UsersRound aria-hidden="true" size={15} /> Спільнота
        </p>
        <h1>
          Читати разом — <em>тепліше.</em>
        </h1>
        <p className="cm-lead">
          Клуби за інтересами, обговорення й літературні вечори. Знаходь своїх людей.
        </p>
        <p className="cm-sample">Попередній перегляд · клуби й обговорення ще переносяться</p>
      </section>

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
              setSelectedWork(shareSlug ?? '');
              setComposerOpen(true);
            }}
          >
            <span className="cm-story-ring is-add">
              <Plus aria-hidden="true" size={22} />
            </span>
            <small>Твоя історія</small>
          </button>
          {stories.data?.map((story) => (
            <button
              key={story.id}
              type="button"
              className="cm-story-item"
              onClick={() => {
                setViewing(story);
              }}
              aria-label={`Історія автора ${story.author.alias}: ${story.work.title}`}
            >
              <span
                className="cm-story-ring"
                style={{ '--h': hue(story.author.alias) } as CSSProperties}
              >
                <Avatar name={story.author.alias} size="lg" appearance={story.author.appearance} />
              </span>
              <small>
                {story.author.alias}
                <UserBadge appearance={story.author.appearance} size={14} />
              </small>
            </button>
          ))}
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
        <StoryComposer
          works={[
            ...(storyWorks.data?.items ?? []),
            ...(selectedWorkQuery.data &&
            !storyWorks.data?.items.some((work) => work.slug === selectedWorkQuery.data.slug)
              ? [selectedWorkQuery.data]
              : []),
          ]}
          loading={storyWorks.isPending || (Boolean(selectedWork) && selectedWorkQuery.isPending)}
          error={
            createStory.error instanceof Error
              ? createStory.error.message
              : storyWorks.isError
                ? 'Не вдалося завантажити твори. Спробуй ще раз.'
                : null
          }
          pending={createStory.isPending}
          workSlug={selectedWork}
          workSearch={workSearch}
          caption={caption}
          onWorkChange={setSelectedWork}
          onWorkSearch={setWorkSearch}
          onCaptionChange={setCaption}
          onClose={() => {
            setComposerOpen(false);
            setSearchParams({}, { replace: true });
          }}
          onSubmit={() => {
            if (!selectedWork) return;
            createStory.mutate({ work_slug: selectedWork, caption });
          }}
        />
      ) : null}
      {viewing ? (
        <StoryViewer
          story={viewing}
          deleting={deleteStory.isPending}
          onClose={() => {
            setViewing(null);
          }}
          onDelete={() => {
            deleteStory.mutate(viewing.id);
          }}
        />
      ) : null}

      <section aria-labelledby="clubs-title" data-reveal>
        <header className="cm-head">
          <h2 id="clubs-title">Спільноти</h2>
          <button type="button" className="cm-ghost" disabled>
            <Plus aria-hidden="true" size={15} /> Створити
          </button>
        </header>
        <ul className="cm-clubs">
          {CLUBS.map((club, at) => {
            const isIn = joined.includes(club.id);
            return (
              <li key={club.id} style={{ '--h': hue(club.name), '--i': at } as CSSProperties}>
                <span className="cm-club-art" aria-hidden="true">
                  {club.name[0]}
                </span>
                <span className="cm-club-tag">{club.tag}</span>
                <strong>{club.name}</strong>
                <small>{club.about}</small>
                <span className="cm-club-foot">
                  <span>
                    <UsersRound aria-hidden="true" size={14} /> {club.members + (isIn ? 1 : 0)}
                  </span>
                  <button
                    type="button"
                    className={isIn ? 'is-in' : ''}
                    aria-pressed={isIn}
                    onClick={() => {
                      toggle(club.id);
                    }}
                  >
                    {isIn ? (
                      <>
                        <Check aria-hidden="true" size={14} /> Ти тут
                      </>
                    ) : (
                      'Приєднатися'
                    )}
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      <div className="cm-grid">
        <section className="cm-panel" aria-labelledby="topics-title" data-reveal>
          <header className="cm-head">
            <h2 id="topics-title">
              <MessagesSquare aria-hidden="true" size={18} /> Обговорення
            </h2>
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
          </header>
          <ul className="cm-events">
            {EVENTS.map((event) => (
              <li key={event.title}>
                <span className="cm-date">
                  <strong>{event.day}</strong>
                  <small>{event.month}</small>
                </span>
                <span>
                  <strong>{event.title}</strong>
                  <small>
                    <MapPin aria-hidden="true" size={12} /> {event.place}
                  </small>
                </span>
              </li>
            ))}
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
              <Sparkles aria-hidden="true" size={15} /> Усі твори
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

function StoryComposer({
  works,
  loading,
  error,
  pending,
  workSlug,
  workSearch,
  caption,
  onWorkChange,
  onWorkSearch,
  onCaptionChange,
  onClose,
  onSubmit,
}: {
  works: Work[] | undefined;
  loading: boolean;
  error: string | null;
  pending: boolean;
  workSlug: string;
  workSearch: string;
  caption: string;
  onWorkChange: (slug: string) => void;
  onWorkSearch: (query: string) => void;
  onCaptionChange: (value: string) => void;
  onClose: () => void;
  onSubmit: () => void;
}) {
  return (
    <Modal title="Поділитися твором" onClose={onClose}>
      <form
        className="cm-story-form"
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
      >
        <SearchField
          label="Знайти твір"
          placeholder="Назва або автор"
          value={workSearch}
          onChange={onWorkSearch}
        />
        <label>
          Твір
          <select
            value={workSlug}
            onChange={(event) => {
              onWorkChange(event.target.value);
            }}
            required
          >
            <option value="">Обери опублікований твір</option>
            {works?.map((work) => (
              <option key={work.id} value={work.slug}>
                {work.title} · {work.author.alias}
              </option>
            ))}
          </select>
        </label>
        <label>
          Твій підпис <span>необов’язково</span>
          <textarea
            value={caption}
            maxLength={240}
            rows={3}
            placeholder="Чому варто прочитати?"
            onChange={(event) => {
              onCaptionChange(event.target.value);
            }}
          />
        </label>
        <p className="cm-story-note">
          <Clock3 aria-hidden="true" size={15} /> Історія буде видима у спільноті 24 години.
        </p>
        {!loading && works?.length === 0 ? (
          <p className="cm-story-note">
            {workSearch.trim()
              ? 'Нічого не знайшли. Спробуй іншу назву або автора.'
              : 'Опубліковані твори з’являться тут для поширення.'}
          </p>
        ) : null}
        {loading ? <Skeleton variant="line" count={2} label="Завантажуємо твори…" /> : null}
        {error ? (
          <p className="cm-story-error" role="alert">
            {error}
          </p>
        ) : null}
        <footer>
          <button type="button" className="cm-story-cancel" onClick={onClose}>
            Скасувати
          </button>
          <button
            type="submit"
            className="cm-story-publish"
            disabled={pending || loading || !works?.length}
          >
            <Send aria-hidden="true" size={15} /> Поділитися
          </button>
        </footer>
      </form>
    </Modal>
  );
}

function StoryViewer({
  story,
  deleting,
  onClose,
  onDelete,
}: {
  story: Story;
  deleting: boolean;
  onClose: () => void;
  onDelete: () => void;
}) {
  return (
    <Modal title={`Історія · ${story.author.alias}`} onClose={onClose}>
      <div className="cm-story-view">
        <p className="cm-story-view-author">
          <Avatar name={story.author.alias} size="sm" appearance={story.author.appearance} />
          <span>
            {story.author.alias}
            <UserBadge appearance={story.author.appearance} />
          </span>
          <small>24 години</small>
        </p>
        {story.caption ? <p className="cm-story-view-caption">{story.caption}</p> : null}
        <Link to={`/works/${story.work.slug}`} className="cm-story-work" onClick={onClose}>
          <span className="cm-story-work-kicker">{story.work.category?.label ?? 'Твір'}</span>
          <strong>{story.work.title}</strong>
          <small>
            {story.work.author.alias} · {story.work.minutes} хв читання
          </small>
          <span>Відкрити твір →</span>
        </Link>
        {story.mine ? (
          <button type="button" className="cm-story-delete" disabled={deleting} onClick={onDelete}>
            Видалити історію
          </button>
        ) : null}
      </div>
    </Modal>
  );
}

function Modal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);
  const close = () => {
    smooth(onClose);
  };
  return (
    <dialog ref={ref} className="cm-dialog" aria-label={title} onClose={close}>
      <header>
        <h2>{title}</h2>
        <button type="button" aria-label="Закрити" onClick={close}>
          <X aria-hidden="true" size={18} />
        </button>
      </header>
      {children}
    </dialog>
  );
}
