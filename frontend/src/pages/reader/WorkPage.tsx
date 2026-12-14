import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';

import { api, unwrap } from '@/shared/api/client';

import './reader.css';
import { Loader, Skeleton } from '@/shared/components/Loader';

export function WorkPage() {
  const { slug = '' } = useParams();
  const query = useQuery({
    queryKey: ['work', slug],
    queryFn: () => unwrap(api.GET('/api/v1/works/{slug}', { params: { path: { slug } } })),
  });

  if (query.isPending)
    return (
      <main className="reader-page reader-reading">
        <Loader full label="Відкриваємо твір…" />
      </main>
    );
  if (query.isError)
    return (
      <main className="reader-page reader-reading">
        <p role="alert">Не вдалося відкрити цей твір.</p>
        <Link to="/read">До каталогу</Link>
      </main>
    );
  const work = query.data;

  return (
    <main className="reader-page reader-reading">
      <Link className="reader-back" to="/read">
        ← До каталогу
      </Link>
      <header>
        <p className="reader-kicker">
          {work.category?.label ?? work.format} · {work.minutes} хв читання
        </p>
        <h1>{work.title}</h1>
        <p className="reader-byline">
          Автор: <Link to={`/authors/${work.author.slug}`}>{work.author.alias}</Link>
        </p>
        {work.summary ? <p className="reader-summary">{work.summary}</p> : null}
      </header>
      {work.chapters.length ? (
        <nav className="reader-chapter-list" aria-label="Розділи твору">
          <h2>Зміст</h2>
          {work.chapters.map((chapter) => (
            <Link key={chapter.id} to={`/works/${work.slug}/chapters/${String(chapter.position)}`}>
              <span>{chapter.title || `Розділ ${String(chapter.position)}`}</span>
              <small>{chapter.word_count} слів</small>
            </Link>
          ))}
        </nav>
      ) : null}
      {work.body ? <article className="reader-prose">{work.body}</article> : null}
    </main>
  );
}

export function ChapterPage() {
  const { slug = '', position = '' } = useParams();
  const chapterNumber = Number(position);
  const query = useQuery({
    queryKey: ['chapter', slug, chapterNumber],
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/works/{slug}/chapters/{position}', {
          params: { path: { slug, position: chapterNumber } },
        }),
      ),
    enabled: Number.isInteger(chapterNumber) && chapterNumber > 0,
  });

  if (!Number.isInteger(chapterNumber) || chapterNumber <= 0)
    return (
      <main className="reader-page reader-reading">
        <p role="alert">Невідомий номер розділу.</p>
        <Link to={`/works/${slug}`}>До твору</Link>
      </main>
    );
  if (query.isPending)
    return (
      <main className="reader-page reader-reading">
        <Loader full label="Відкриваємо розділ…" />
      </main>
    );
  if (query.isError)
    return (
      <main className="reader-page reader-reading">
        <p role="alert">Не вдалося відкрити цей розділ.</p>
        <Link to={`/works/${slug}`}>До твору</Link>
      </main>
    );

  return (
    <main className="reader-page reader-reading">
      <Link className="reader-back" to={`/works/${slug}`}>
        ← До змісту
      </Link>
      <header>
        <p className="reader-kicker">РОЗДІЛ {query.data.position}</p>
        <h1>{query.data.title}</h1>
      </header>
      <article className="reader-prose">{query.data.body}</article>
      <Link className="reader-back" to={`/works/${slug}`}>
        До змісту твору →
      </Link>
    </main>
  );
}

export function AuthorPage() {
  const { slug = '' } = useParams();
  const query = useQuery({
    queryKey: ['author', slug],
    queryFn: () => unwrap(api.GET('/api/v1/authors/{slug}', { params: { path: { slug } } })),
  });

  if (query.isPending)
    return (
      <main className="reader-page reader-reading">
        <Loader full label="Завантажуємо сторінку автора…" />
      </main>
    );
  if (query.isError)
    return (
      <main className="reader-page reader-reading">
        <p role="alert">Не вдалося знайти автора.</p>
        <Link to="/read">До каталогу</Link>
      </main>
    );

  return (
    <main className="reader-page reader-reading">
      <Link className="reader-back" to="/read">
        ← До каталогу
      </Link>
      <header>
        <p className="reader-kicker">АВТОР</p>
        <h1>{query.data.alias}</h1>
      </header>
      <div className="reader-work-grid">
        {query.data.works.items.map((work) => (
          <article className="reader-work-card" key={work.id}>
            <p className="reader-kicker">{work.category?.label ?? work.format}</p>
            <h2>
              <Link to={`/works/${work.slug}`}>{work.title}</Link>
            </h2>
            <p>{work.excerpt || work.summary}</p>
          </article>
        ))}
      </div>
      {query.data.works.total === 0 ? <p>Автор поки не має опублікованих творів.</p> : null}
    </main>
  );
}
