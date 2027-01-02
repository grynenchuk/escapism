import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Clock, Eye, Send } from 'lucide-react';
import { type CSSProperties, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';

import { RichPreview } from '@/shared/components/RichText';
import { UserBadge } from '@/features/economy/Cosmetics';
import { PromotedShelf } from '@/features/premium/PromotedShelf';
import { useMe } from '@/features/auth/session';
import { Avatar } from '@/features/shell/AppShell';
import { ShareWork } from '@/features/social/ShareWork';
import { useSeen } from '@/features/tracking/seen';
import { WorkMenu } from '@/features/works/WorkMenu';
import { useSearchReport } from '@/features/tracking/useSearchReport';
import { MoreOnScroll } from '@/shared/components/MoreOnScroll';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { ErrorState } from '@/shared/components/ErrorState';
import { Skeleton } from '@/shared/components/Loader';
import { SearchField } from '@/shared/components/SearchField';
import { plural } from '@/shared/lib/plural';

import '@/pages/reader/reader.css';
import '@/pages/public/home/home.css';
import './catalogue.css';

import { MoodPicker } from '@/pages/public/home/MoodPicker';
import { BookFace } from '@/pages/public/BookFace';
import { QuickView } from '@/pages/public/QuickView';
import { Leaf } from '@/pages/reader/Leaf';
import { WorkReading } from '@/pages/reader/WorkPage';
import { genresOf, rubricOf, topRubrics } from '@/shared/lib/rubrics';
import { searchTerm } from '@/shared/lib/search';
import { READ_TITLE, rubricWords } from '@/shared/seo/titles';

type Work = components['schemas']['WorkCard'];

const FORMAT: Record<Work['format'], string> = { post: 'Допис', article: 'Стаття', book: 'Книга' };

const PAGE_SIZE = 24;
/** The most the API gives at once. */
const MOST = 100;

const relative = new Intl.RelativeTimeFormat('uk', { numeric: 'auto' });
const published = new Intl.DateTimeFormat('uk-UA', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

/** The publication date; a fresh work also says how long ago that was. */
function when(iso: string): string {
  const minutes = Math.round((Date.parse(iso) - Date.now()) / 60_000);
  if (Number.isNaN(minutes)) return '';
  const date = published.format(Date.parse(iso));
  if (minutes > -60) return `${date} · ${relative.format(Math.min(minutes, 0), 'minute')}`;
  if (minutes > -60 * 24) return `${date} · ${relative.format(Math.round(minutes / 60), 'hour')}`;
  if (minutes > -60 * 24 * 7)
    return `${date} · ${relative.format(Math.round(minutes / 1440), 'day')}`;
  return date;
}

/** A work as a card: its face, its title and opening, and who wrote it. The title covers the card. */
function CatalogueItem({
  work,
  to,
  lead,
  onPeek,
}: {
  work: Work;
  to: string;
  lead: boolean;
  onPeek: () => void;
}) {
  const opening = work.summary || work.excerpt;
  const seen = useSeen(work.id);
  const { alias, slug, appearance } = work.author;
  return (
    <li ref={seen} className={`cat-card ${lead ? 'is-lead' : ''}`}>
      {work.format === 'book' ? (
        <BookFace work={work} className="cat-card-leaf" />
      ) : (
        <Leaf work={work} className="cat-card-leaf" />
      )}
      <div className="cat-card-text">
        <p className="cat-card-kicker">
          {lead ? 'Найновіше · ' : ''}
          {work.category?.label ?? FORMAT[work.format]}
          <span>
            <Clock aria-hidden="true" size={13} /> {work.minutes} хв
          </span>
        </p>
        <h3 className="cat-title">
          <Link to={to} preventScrollReset>
            {work.title}
          </Link>
        </h3>
        {opening ? (
          // A leaf without a picture already carries the excerpt (or the summary).
          <p
            className="cat-opening"
            data-echo={opening === (work.excerpt || work.summary) || undefined}
          >
            <RichPreview text={opening} />
          </p>
        ) : null}
        <div className="cat-card-foot">
          <Link to={`/authors/${slug}`} className="cat-author">
            <Avatar name={alias} size="sm" appearance={appearance} />
            <span>
              <strong>
                {alias}
                <UserBadge appearance={appearance} size={14} />
              </strong>
              <time dateTime={work.published_at}>{when(work.published_at)}</time>
            </span>
          </Link>
          <button
            type="button"
            className="cat-peek"
            aria-label={`Швидкий перегляд ${work.format === 'book' ? 'книжки' : 'твору'} «${work.title}»`}
            aria-haspopup="dialog"
            title={work.format === 'book' ? 'Зазирнути в книжку' : 'Переглянути'}
            onClick={onPeek}
          >
            <Eye aria-hidden="true" size={17} />
          </button>
          <span className="cat-share">
            <ShareWork work={work} label={`Надіслати твір «${work.title}» або поділитися ним`}>
              <Send aria-hidden="true" size={17} />
            </ShareWork>
          </span>
          <WorkMenu work={work} className="cat-menu" />
        </div>
      </div>
    </li>
  );
}

type Order = 'newest' | 'popular' | 'oldest';
const ORDERS: [Order, string][] = [
  ['newest', 'Нові'],
  ['popular', 'Популярні'],
  ['oldest', 'Давні'],
];
const TITLES: Record<Order, string> = {
  newest: 'Нове в каталозі',
  popular: 'Найулюбленіше',
  oldest: 'З перших сторінок',
};

export function CataloguePage() {
  const guest = useMe().data === null;
  // The shell's search bar lands here with ?q=, so the catalogue opens already filtered.
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { rubric: page } = useParams();
  const fromSearch = params.get('q') ?? '';
  // ?work= opens a text in place of the list: the search, rubrics and header stay where they are.
  const opened = params.get('work');
  const withWork = (slug: string | null) => {
    const next = new URLSearchParams(params);
    if (slug) next.set('work', slug);
    else next.delete('work');
    const query = next.toString();
    return `${location.pathname}${query ? `?${query}` : ''}`;
  };

  // The work looked at in a window over the list.
  const [peeked, setPeeked] = useState<Work | null>(null);

  const results = useRef<HTMLElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // Bring the top of the text (or the list on return) into view, without jumping the page.
    const box = results.current?.getBoundingClientRect();
    const away = box && (box.top < 0 || (opened && box.top > window.innerHeight * 0.25));
    if (away) results.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [opened]);

  const [term, setTerm] = useState(fromSearch);
  const [queryText, setQueryText] = useState(() => searchTerm(fromSearch));
  const [seen, setSeen] = useState(fromSearch);
  const syncQuery = useCallback(
    (q: string) => {
      setSeen(q);
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          if (q) next.set('q', q);
          else next.delete('q');
          return next;
        },
        { replace: true, preventScrollReset: true },
      );
    },
    [setParams],
  );
  if (seen !== fromSearch) {
    setSeen(fromSearch);
    setTerm(fromSearch);
    setQueryText(searchTerm(fromSearch));
  }
  // Search as you type, after a short pause, so each keystroke is not a request.
  useEffect(() => {
    const next = searchTerm(term);
    if (next === queryText) return;
    const timer = window.setTimeout(() => {
      setQueryText(next);
      syncQuery(next);
    }, 350);
    return () => {
      window.clearTimeout(timer);
    };
  }, [term, queryText, syncQuery]);

  // "/" jumps to the search field from anywhere on the page, as on most reading sites.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target?.closest('input, textarea, [contenteditable="true"]');
      if (event.key === '/' && !typing && !event.metaKey && !event.ctrlKey) {
        event.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  // The search button of the top bar brings people here to type, so the field takes the cursor.
  const { key } = location;
  const state = location.state as { focusSearch?: boolean } | null;
  useEffect(() => {
    if (state?.focusSearch) input.current?.focus();
  }, [key, state]);

  // The rubric lives in the address, so "back" from a text finds the list filtered as it was left. Each
  // has a page of its own for search engines: /read/poetry-love. Older links carry ?rubric= instead.
  const categoryId = page ?? params.get('rubric') ?? '';
  const rubricPath = (id: string) => {
    const next = new URLSearchParams(params);
    next.delete('rubric');
    const query = next.toString();
    return `/read${id ? `/${id}` : ''}${query ? `?${query}` : ''}`;
  };
  // Whose works and in what order live there too.
  const friends = !guest && params.get('from') === 'friends';
  const order = ORDERS.find(([id]) => id === params.get('sort'))?.[0] ?? 'newest';
  const choose = (name: 'from' | 'sort', value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    setParams(next, { replace: true, preventScrollReset: true });
  };
  // How far the reader has opened this very list: another search or rubric starts from the top.
  const list = `${queryText}|${categoryId}|${order}|${String(friends)}`;
  const [reach, setReach] = useState({ list, limit: PAGE_SIZE });
  const limit = reach.list === list ? reach.limit : PAGE_SIZE;
  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: () => unwrap(api.GET('/api/v1/categories')),
  });
  const works = useQuery({
    queryKey: ['catalogue', queryText, categoryId, order, friends, limit],
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/works', {
          params: {
            query: {
              limit,
              ...(queryText ? { q: queryText } : {}),
              ...(categoryId ? { category_id: categoryId } : {}),
              ...(order === 'newest' ? {} : { sort: order }),
              ...(friends ? { following: true } : {}),
            },
          },
        }),
      ),
    // A new rubric or search keeps the current list on screen until the next one arrives.
    placeholderData: keepPreviousData,
  });
  // Only another list dims the one on screen; opening more of the same list does not.
  const more = limit > PAGE_SIZE && works.isPlaceholderData;
  const updating = works.isPlaceholderData && !more;
  const filtered = Boolean(queryText || categoryId || friends);
  const rubric = categories.data?.find((category) => category.id === categoryId)?.label;
  const words = rubric ? rubricWords(categoryId, rubric) : null;
  const total = works.data?.total;
  const rubricId = rubricOf(categories.data ?? [], categoryId);
  const genres = genresOf(categories.data ?? [], rubricId);
  // Within a rubric, nothing found says more about the rubric than about the search.
  useSearchReport(
    'catalogue',
    queryText,
    categoryId || friends || works.isPlaceholderData || total === undefined ? undefined : total > 0,
  );

  const reset = () => {
    setTerm('');
    setQueryText('');
    setSeen('');
    const next = new URLSearchParams(params);
    next.delete('q');
    next.delete('rubric');
    next.delete('from');
    const query = next.toString();
    void navigate(`/read${query ? `?${query}` : ''}`, { replace: true, preventScrollReset: true });
  };

  return (
    <div className="reader-page public-catalogue cat">
      <header className="cat-head">
        <h1 aria-label="Читай у своєму темпі.">
          <span className="home-word" style={{ '--step': 1 } as CSSProperties} aria-hidden="true">
            Читай
          </span>{' '}
          <span className="home-word" style={{ '--step': 2 } as CSSProperties} aria-hidden="true">
            у
          </span>{' '}
          <span className="home-word" style={{ '--step': 3 } as CSSProperties} aria-hidden="true">
            <em>своєму</em>
          </span>{' '}
          <span className="home-word" style={{ '--step': 4 } as CSSProperties} aria-hidden="true">
            темпі.
          </span>
        </h1>
        <form
          className="cat-search home-rise"
          style={{ '--step': 3 } as CSSProperties}
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            setQueryText(searchTerm(term));
            syncQuery(searchTerm(term));
            input.current?.blur();
          }}
        >
          <SearchField
            ref={input}
            label="Пошук творів та авторів"
            placeholder="Твір, автор або слово з тексту"
            hint="/"
            value={term}
            onChange={(next) => {
              setTerm(next);
              // Emptying the field shows the whole catalogue at once, without the typing pause.
              if (!next) {
                setQueryText('');
                syncQuery('');
              }
            }}
          />
        </form>
      </header>

      {guest ? <MoodPicker /> : null}

      {opened ? null : <title>{words ? `${words.title} — Escapism` : READ_TITLE}</title>}
      <nav className={`cat-rubrics ${opened ? 'is-reading' : ''}`} aria-label="Рубрики творів">
        <div className="cat-rubrics-row">
          <Link
            className="cat-rubric"
            aria-current={categoryId ? undefined : 'page'}
            to={rubricPath('')}
            replace
            preventScrollReset
          >
            Усе
          </Link>
          {topRubrics(categories.data ?? []).map((category) => (
            <Link
              className="cat-rubric"
              aria-current={category.id === rubricId ? 'page' : undefined}
              key={category.id}
              to={rubricPath(category.id)}
              replace
              preventScrollReset
            >
              {category.label}
            </Link>
          ))}
        </div>
        {genres.length ? (
          <div className="cat-rubrics-row" role="group" aria-label="Підвиди">
            {genres.map((genre) => (
              <Link
                className="cat-rubric"
                aria-current={genre.id === categoryId ? 'page' : undefined}
                key={genre.id}
                // A second press returns to the whole rubric.
                to={rubricPath(genre.id === categoryId ? rubricId : genre.id)}
                replace
                preventScrollReset
              >
                {genre.label}
              </Link>
            ))}
          </div>
        ) : null}
      </nav>

      <PromotedShelf />

      <section
        ref={results}
        className="cat-body"
        aria-labelledby={opened ? undefined : 'catalogue-title'}
        aria-label={opened ? 'Твір' : undefined}
      >
        {opened ? (
          <div key={opened} className="reader-reading catalogue-swap cat-reading">
            <WorkReading slug={opened} back={withWork(null)} />
          </div>
        ) : (
          <div key="list" className="catalogue-swap">
            <div className="cat-status">
              <h2 id="catalogue-title">
                {queryText
                  ? `«${queryText}»`
                  : (rubric ?? (friends ? 'Твори друзів' : TITLES[order]))}
              </h2>
              <p aria-live="polite">
                {total === undefined
                  ? ''
                  : `${String(total)} ${plural(total, 'твір', 'твори', 'творів')}`}
              </p>
            </div>

            {words && !queryText ? <p className="cat-about">{words.description}</p> : null}

            <div className="cat-order">
              {guest ? null : (
                <div className="segmented" role="group" aria-label="Чиї твори">
                  {[false, true].map((own) => (
                    <button
                      key={String(own)}
                      type="button"
                      aria-pressed={friends === own}
                      onClick={() => {
                        choose('from', own ? 'friends' : '');
                      }}
                    >
                      {own ? 'Друзі' : 'Усі'}
                    </button>
                  ))}
                </div>
              )}
              <div className="segmented" role="group" aria-label="Порядок">
                {ORDERS.map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={order === id}
                    onClick={() => {
                      choose('sort', id === 'newest' ? '' : id);
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {works.isPending ? (
              <Skeleton variant="cover" count={6} label="Завантажуємо каталог…" />
            ) : null}
            {works.isError ? (
              <ErrorState
                compact
                title="Каталог не завантажився"
                onRetry={() => void works.refetch()}
              />
            ) : null}

            {works.data?.items.length === 0 ? (
              filtered ? (
                <div className="cat-empty">
                  <strong>Нічого не знайшлося</strong>
                  <span>
                    {friends
                      ? 'Тут твори авторів, з якими ти дружиш. Знайди своїх у «Людях».'
                      : 'Спробуй інше слово або іншу рубрику.'}
                  </span>
                  <button type="button" onClick={reset}>
                    Показати весь каталог
                  </button>
                </div>
              ) : (
                <div className="cat-empty">
                  <strong>Каталог наповнюється</strong>
                  <span>Поки що твори доступні в чинному Escapism.</span>
                  <a href="https://escapism.top/" target="_blank" rel="noreferrer">
                    Відкрити чинний каталог
                  </a>
                </div>
              )
            ) : null}

            {works.data?.items.length ? (
              <div className={`cat-results ${updating ? 'is-updating' : ''}`} aria-busy={updating}>
                <ul key={list} className="cat-list">
                  {works.data.items.map((work, index) => (
                    <CatalogueItem
                      key={work.id}
                      work={work}
                      to={withWork(work.slug)}
                      lead={index === 0 && !filtered}
                      onPeek={() => {
                        setPeeked(work);
                      }}
                    />
                  ))}
                </ul>
                {works.data.items.length < Math.min(works.data.total, MOST) ? (
                  <MoreOnScroll
                    busy={works.isFetching}
                    failed={works.isError}
                    onMore={() => {
                      setReach({ list, limit: Math.min(limit + PAGE_SIZE, MOST) });
                    }}
                  />
                ) : null}
              </div>
            ) : null}
          </div>
        )}
      </section>

      {peeked ? (
        <QuickView
          work={peeked}
          to={withWork(peeked.slug)}
          onClose={() => {
            setPeeked(null);
          }}
        />
      ) : null}

      {guest ? (
        <p className="cat-foot">
          Маєш профіль? <Link to="/sign-in">Увійди</Link>, щоб дружити з авторами й ділитися
          прочитаним.
        </p>
      ) : null}
    </div>
  );
}
