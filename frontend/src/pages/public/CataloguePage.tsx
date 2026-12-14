import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { BookOpen, Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import { Skeleton } from '@/shared/components/Loader';
import { ErrorState } from '@/shared/components/ErrorState';
import { useMe } from '@/features/auth/session';
import { api, unwrap } from '@/shared/api/client';

import '@/pages/reader/reader.css';
import '@/pages/public/home/home.css';

import { MoodPicker } from '@/pages/public/home/MoodPicker';
import { WorkCard } from '@/pages/reader/WorkCard';
import { WorkReading } from '@/pages/reader/WorkPage';

export function CataloguePage() {
  const guest = useMe().data === null;
  // The shell's search bar lands here with ?q=, so the catalogue opens already filtered.
  const [params] = useSearchParams();
  const fromSearch = params.get('q') ?? '';
  // ?work= opens a text in place of the cards: the search, rubrics and header stay where they are.
  const opened = params.get('work');
  const withWork = (slug: string | null) => {
    const next = new URLSearchParams(params);
    if (slug) next.set('work', slug);
    else next.delete('work');
    const query = next.toString();
    return `/read${query ? `?${query}` : ''}`;
  };
  const results = useRef<HTMLElement>(null);
  useEffect(() => {
    // Bring the top of the text (or the cards on return) into view, without jumping the page.
    const box = results.current?.getBoundingClientRect();
    // An opened work is always brought up to the top of the screen: you came to read it.
    const away = box && (box.top < 0 || (opened && box.top > window.innerHeight * 0.25));
    if (away) results.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [opened]);
  const [term, setTerm] = useState(fromSearch);
  const [queryText, setQueryText] = useState(fromSearch);
  const [seen, setSeen] = useState(fromSearch);
  if (seen !== fromSearch) {
    setSeen(fromSearch);
    setTerm(fromSearch);
    setQueryText(fromSearch);
  }
  const [categoryId, setCategoryId] = useState('');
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
    // A new rubric or search keeps the current cards on screen until the next list arrives,
    // so only the list changes: no skeleton flash, no jump of the page.
    placeholderData: keepPreviousData,
  });
  const updating = works.isPlaceholderData;

  const page = (
    <div className="reader-page public-catalogue">
      <header className="reader-hero public-catalogue-hero">
        <div>
          <p className="reader-kicker">ВІДКРИТИЙ КАТАЛОГ</p>
          <h1>Читай у своєму темпі.</h1>
          <p className="reader-lead">
            Твори Escapism відкриті для читання. Знайди історію або автора, з яких хочеться почати.
          </p>
          <form
            className="catalogue-search"
            onSubmit={(event) => {
              event.preventDefault();
              setQueryText(term.trim());
            }}
          >
            <label className="sr-only" htmlFor="catalogue-search">
              Пошук творів та авторів
            </label>
            <Search aria-hidden="true" size={18} />
            <input
              id="catalogue-search"
              value={term}
              placeholder="Пошук творів та авторів"
              onChange={(event) => {
                setTerm(event.target.value);
              }}
            />
            <button type="submit">Знайти</button>
          </form>
        </div>
        <div className="public-catalogue-mark" aria-hidden="true">
          <BookOpen />
        </div>
      </header>

      {guest ? <MoodPicker /> : null}

      <section className="catalogue-taxonomy" aria-label="Рубрики творів">
        {categories.isPending ? (
          <Skeleton variant="line" count={1} label="Завантажуємо рубрики…" />
        ) : null}
        <button
          type="button"
          aria-pressed={!categoryId}
          onClick={() => {
            setCategoryId('');
          }}
        >
          Усі рубрики
        </button>
        {categories.data?.map((category) => (
          <button
            type="button"
            aria-pressed={category.id === categoryId}
            className="catalogue-taxonomy-item"
            key={category.id}
            onClick={() => {
              setCategoryId(category.id);
            }}
          >
            {category.label}
          </button>
        ))}
      </section>

      <section
        ref={results}
        className="reader-discover"
        aria-labelledby={opened ? undefined : 'public-catalogue-title'}
        aria-label={opened ? 'Твір' : undefined}
      >
        {opened ? (
          <div key={opened} className="reader-reading catalogue-swap">
            <WorkReading slug={opened} back={withWork(null)} />
          </div>
        ) : (
          <div key="list" className="catalogue-swap">
            <div className="reader-section-heading">
              <div>
                <p className="reader-kicker">ДЛЯ ЧИТАННЯ</p>
                <h2 id="public-catalogue-title">
                  {queryText ? `Результати: ${queryText}` : 'Нові твори'}
                </h2>
              </div>
              <p>
                {works.data
                  ? `${String(works.data.total)} творів у каталозі`
                  : 'Обери текст і читай без реєстрації.'}
              </p>
            </div>
            {works.isPending ? <Skeleton count={6} label="Завантажуємо каталог…" /> : null}
            {works.isError ? (
              <ErrorState
                compact
                title="Каталог не завантажився"
                onRetry={() => void works.refetch()}
              />
            ) : null}
            {works.data?.items.length === 0 ? (
              <p className="reader-empty">
                Поки новий каталог наповнюється, твори доступні в чинному Escapism.{' '}
                <a href="https://escapism.top/" target="_blank" rel="noreferrer">
                  Відкрити чинний каталог →
                </a>
              </p>
            ) : null}
            {works.data?.items.length ? (
              <div
                key={`${queryText}|${categoryId}`}
                className={`reader-work-grid catalogue-results ${updating ? 'is-updating' : ''}`}
                aria-busy={updating}
              >
                {works.data.items.map((work) => (
                  <WorkCard key={work.id} work={work} to={withWork(work.slug)} />
                ))}
              </div>
            ) : null}
          </div>
        )}
      </section>
      <p className="catalogue-sign-in">
        Маєш профіль? <Link to="/sign-in">Увійди</Link>, щоб відкрити особисту сторінку.
      </p>
    </div>
  );
  return page;
}
