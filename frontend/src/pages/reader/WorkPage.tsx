import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';

import { api, unwrap } from '@/shared/api/client';

import './reader.css';
import { WorkCard } from './WorkCard';
import { Loader } from '@/shared/components/Loader';
import { ErrorState } from '@/shared/components/ErrorState';

export function WorkPage() {
  const { slug = '' } = useParams();
  return (
    <div className="reader-page reader-reading">
      <WorkReading slug={slug} back="/read" />
    </div>
  );
}

/** The text of a work with its heading and contents; `back` is where "До каталогу" returns. */
export function WorkReading({ slug, back }: { slug: string; back: string }) {
  const query = useQuery({
    queryKey: ['work', slug],
    queryFn: () => unwrap(api.GET('/api/v1/works/{slug}', { params: { path: { slug } } })),
  });

  if (query.isPending) return <Loader full label="Відкриваємо твір…" />;
  if (query.isError)
    return (
      <ErrorState
        title="Твір не відкрився"
        onRetry={() => void query.refetch()}
        back={{ to: back, label: 'До каталогу' }}
      />
    );
  const work = query.data;

  return (
    <>
      <Link className="reader-back" to={back} preventScrollReset>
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
    </>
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
      <div className="reader-page reader-reading">
        <ErrorState
          title="Такого розділу немає"
          text="Перевір посилання або обери розділ у змісті твору."
          back={{ to: `/works/${slug}`, label: 'До твору' }}
        />
      </div>
    );
  if (query.isPending)
    return (
      <div className="reader-page reader-reading">
        <Loader full label="Відкриваємо розділ…" />
      </div>
    );
  if (query.isError)
    return (
      <div className="reader-page reader-reading">
        <ErrorState
          title="Розділ не відкрився"
          onRetry={() => void query.refetch()}
          back={{ to: `/works/${slug}`, label: 'До твору' }}
        />
      </div>
    );

  return (
    <div className="reader-page reader-reading">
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
    </div>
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
      <div className="reader-page reader-reading">
        <Loader full label="Завантажуємо сторінку автора…" />
      </div>
    );
  if (query.isError)
    return (
      <div className="reader-page reader-reading">
        <ErrorState
          title="Сторінка автора не відкрилась"
          onRetry={() => void query.refetch()}
          back={{ to: '/read', label: 'До каталогу' }}
        />
      </div>
    );

  return (
    <div className="reader-page reader-reading">
      <Link className="reader-back" to="/read">
        ← До каталогу
      </Link>
      <header>
        <p className="reader-kicker">АВТОР</p>
        <h1>{query.data.alias}</h1>
      </header>
      <div className="reader-work-grid">
        {query.data.works.items.map((work) => (
          <WorkCard key={work.id} work={work} showAuthor={false} />
        ))}
      </div>
      {query.data.works.total === 0 ? <p>Автор поки не має опублікованих творів.</p> : null}
    </div>
  );
}
