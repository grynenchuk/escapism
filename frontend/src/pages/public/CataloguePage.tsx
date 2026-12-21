import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ArrowRight, Clock, Send } from 'lucide-react';
import { type CSSProperties, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';

import { UserBadge } from '@/features/economy/Cosmetics';
import { useMe } from '@/features/auth/session';
import { ShareToStory } from '@/features/stories/ShareToStory';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { ErrorState } from '@/shared/components/ErrorState';
import { Skeleton } from '@/shared/components/Loader';
import { SearchField } from '@/shared/components/SearchField';

import '@/pages/reader/reader.css';
import '@/pages/public/home/home.css';
import './catalogue.css';

import { MoodPicker } from '@/pages/public/home/MoodPicker';
import { WorkReading } from '@/pages/reader/WorkPage';

type Work = components['schemas']['WorkCard'];

const FORMAT: Record<Work['format'], string> = { post: 'Допис', article: 'Стаття', book: 'Книга' };

/** A stable hue per author, so the same person always has the same initial colour. */
function hueOf(text: string): number {
  let hash = 0;
  for (const char of text) hash = (hash * 31 + char.charCodeAt(0)) % 360;
  return hash;
}

const relative = new Intl.RelativeTimeFormat('uk', { numeric: 'auto' });
function when(iso: string): string {
  const minutes = Math.round((Date.parse(iso) - Date.now()) / 60_000);
  if (Number.isNaN(minutes)) return '';
  if (minutes > -60) return relative.format(Math.min(minutes, 0), 'minute');
  if (minutes > -60 * 24) return relative.format(Math.round(minutes / 60), 'hour');
  if (minutes > -60 * 24 * 7) return relative.format(Math.round(minutes / 1440), 'day');
  return new Intl.DateTimeFormat('uk-UA', { day: 'numeric', month: 'long' }).format(
    Date.parse(iso),
  );
}

function plural(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

function CatalogueItem({
  work,
  to,
  lead,
  index,
}: {
  work: Work;
  to: string;
  lead: boolean;
  index: number;
}) {
  const opening = work.excerpt || work.summary;
  const author = work.author.alias;
  return (
    <li
      className={`cat-item ${lead ? 'is-lead' : ''}`}
      style={{ '--i': Math.min(index, 12), '--hue': hueOf(author) } as CSSProperties}
    >
      <Link
        to={`/authors/${work.author.slug}`}
        className="cat-avatar"
        aria-hidden="true"
        tabIndex={-1}
      >
        {author.trim().charAt(0).toUpperCase()}
      </Link>
      <div>
        <p className="cat-byline">
          <Link to={`/authors/${work.author.slug}`}>
            {author}
            <UserBadge appearance={work.author.appearance} size={14} />
          </Link>
          <span>
            <time dateTime={work.published_at}>{when(work.published_at)}</time>
          </span>
        </p>
        <h3 className="cat-title">
          <Link to={to} preventScrollReset>
            {work.title}
          </Link>
        </h3>
        {work.cover_url ? (
          <img className="work-card-picture" src={work.cover_url} alt="" loading="lazy" />
        ) : null}
        {opening ? <p className="cat-opening">{opening}</p> : null}
        <div className="cat-meta">
          <span className="cat-tag">{work.category?.label ?? FORMAT[work.format]}</span>
          <span>
            <Clock aria-hidden="true" size={14} />
            {work.minutes} хв
          </span>
          <span className="cat-actions">
            <ShareToStory work={work} label={`Поділитися твором «${work.title}» в історії`}>
              <Send aria-hidden="true" size={15} />
              <span>В історію</span>
            </ShareToStory>
            <Link to={to} preventScrollReset className="cat-read" tabIndex={-1} aria-hidden="true">
              Читати <ArrowRight size={15} />
            </Link>
          </span>
        </div>
      </div>
    </li>
  );
}

export function CataloguePage() {
  const guest = useMe().data === null;
  // The shell's search bar lands here with ?q=, so the catalogue opens already filtered.
  const [params, setParams] = useSearchParams();
  const fromSearch = params.get('q') ?? '';
  // ?work= opens a text in place of the list: the search, rubrics and header stay where they are.
  const opened = params.get('work');
  const withWork = (slug: string | null) => {
    const next = new URLSearchParams(params);
    if (slug) next.set('work', slug);
    else next.delete('work');
    const query = next.toString();
    return `/read${query ? `?${query}` : ''}`;
  };

  const results = useRef<HTMLElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    // Bring the top of the text (or the list on return) into view, without jumping the page.
    const box = results.current?.getBoundingClientRect();
    const away = box && (box.top < 0 || (opened && box.top > window.innerHeight * 0.25));
    if (away) results.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [opened]);

  const [term, setTerm] = useState(fromSearch);
  const [queryText, setQueryText] = useState(fromSearch);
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
    setQueryText(fromSearch);
  }
  // Search as you type, after a short pause, so each keystroke is not a request.
  useEffect(() => {
    const next = term.trim();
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
  const location = useLocation();
  const { key } = location;
  const state = location.state as { focusSearch?: boolean } | null;
  useEffect(() => {
    if (state?.focusSearch) input.current?.focus();
  }, [key, state]);

  // The rubric lives in the address, so "back" from a text finds the list filtered as it was left.
  const categoryId = params.get('rubric') ?? '';
  const setCategoryId = (id: string) => {
    const next = new URLSearchParams(params);
    if (id) next.set('rubric', id);
    else next.delete('rubric');
    setParams(next, { replace: true, preventScrollReset: true });
  };
  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: () => unwrap(api.GET('/api/v1/categories')),
  });
  const works = useQuery({
    queryKey: ['catalogue', queryText, categoryId],
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/works', {
          params: {
            query: {
              limit: 30,
              ...(queryText ? { q: queryText } : {}),
              ...(categoryId ? { category_id: categoryId } : {}),
            },
          },
        }),
      ),
    // A new rubric or search keeps the current list on screen until the next one arrives.
    placeholderData: keepPreviousData,
  });
  const updating = works.isPlaceholderData;
  const filtered = Boolean(queryText || categoryId);
  const rubric = categories.data?.find((category) => category.id === categoryId)?.label;
  const total = works.data?.total;

  const reset = () => {
    setTerm('');
    setQueryText('');
    setSeen('');
    const next = new URLSearchParams(params);
    next.delete('q');
    next.delete('rubric');
    setParams(next, { replace: true, preventScrollReset: true });
  };

  return (
    <div className="reader-page public-catalogue cat">
      <header className="cat-head">
        <p className="cat-kicker home-rise" style={{ '--step': 0 } as CSSProperties}>
          Відкритий каталог
        </p>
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
        <p className="cat-lead home-rise" style={{ '--step': 6 } as CSSProperties}>
          Твори Escapism відкриті для читання. Знайди історію або автора, з яких хочеться почати.
        </p>
        <form
          className="cat-search home-rise"
          style={{ '--step': 7 } as CSSProperties}
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            setQueryText(term.trim());
            syncQuery(term.trim());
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

      {opened ? null : <title>Читати — Escapism</title>}
      <nav className={`cat-rubrics ${opened ? 'is-reading' : ''}`} aria-label="Рубрики творів">
        <div className="cat-rubrics-row">
          <button
            type="button"
            className="cat-rubric"
            aria-pressed={!categoryId}
            onClick={() => {
              setCategoryId('');
            }}
          >
            Усе
          </button>
          {categories.data?.map((category) => (
            <button
              type="button"
              className="cat-rubric"
              aria-pressed={category.id === categoryId}
              key={category.id}
              onClick={() => {
                setCategoryId(category.id);
              }}
            >
              {category.label}
            </button>
          ))}
        </div>
      </nav>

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
                {queryText ? `«${queryText}»` : (rubric ?? 'Нове в каталозі')}
              </h2>
              <p aria-live="polite">
                {total === undefined
                  ? ''
                  : `${String(total)} ${plural(total, 'твір', 'твори', 'творів')}`}
              </p>
            </div>

            {works.isPending ? <Skeleton count={5} label="Завантажуємо каталог…" /> : null}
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
                  <span>Спробуй інше слово або іншу рубрику.</span>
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
                <ul key={`${queryText}|${categoryId}`} className="cat-list">
                  {works.data.items.map((work, index) => (
                    <CatalogueItem
                      key={work.id}
                      work={work}
                      to={withWork(work.slug)}
                      lead={index === 0 && !filtered}
                      index={index}
                    />
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        )}
      </section>

      {guest ? (
        <p className="cat-foot">
          Маєш профіль? <Link to="/sign-in">Увійди</Link>, щоб стежити за авторами й ділитися
          прочитаним.
        </p>
      ) : null}
    </div>
  );
}
