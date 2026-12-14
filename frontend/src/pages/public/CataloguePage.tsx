import { useQuery } from '@tanstack/react-query';
import { BookOpen, Search } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';

import { Skeleton } from '@/shared/components/Loader';
import { useMe } from '@/features/auth/session';
import { api, unwrap } from '@/shared/api/client';

import '@/pages/reader/reader.css';
import '@/pages/public/home/home.css';

import { MoodPicker } from '@/pages/public/home/MoodPicker';

export function CataloguePage() {
  const guest = useMe().data === null;
  const [term, setTerm] = useState('');
  const [queryText, setQueryText] = useState('');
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
  });

  return (
    <main className="reader-page public-catalogue">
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

      <section className="reader-discover" aria-labelledby="public-catalogue-title">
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
        {works.isError ? <p role="alert">Не вдалося завантажити каталог. Спробуй ще раз.</p> : null}
        {works.data?.items.length === 0 ? (
          <p className="reader-empty">
            Поки новий каталог наповнюється, твори доступні в чинному Escapism.{' '}
            <a href="https://escapism.top/" target="_blank" rel="noreferrer">
              Відкрити чинний каталог →
            </a>
          </p>
        ) : null}
        {works.data?.items.length ? (
          <div className="reader-work-grid">
            {works.data.items.map((work) => (
              <article className="reader-work-card" key={work.id}>
                <p className="reader-kicker">{work.category?.label ?? work.format}</p>
                <h2>
                  <Link to={`/works/${work.slug}`}>{work.title}</Link>
                </h2>
                <p>{work.excerpt || work.summary}</p>
                <div>
                  <Link to={`/authors/${work.author.slug}`}>{work.author.alias}</Link>
                  <span>{work.minutes} хв читання</span>
                </div>
              </article>
            ))}
          </div>
        ) : null}
      </section>
      <p className="catalogue-sign-in">
        Маєш профіль? <Link to="/sign-in">Увійди</Link>, щоб відкрити особисту сторінку.
      </p>
    </main>
  );
}
