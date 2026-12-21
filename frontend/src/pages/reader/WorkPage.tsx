import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';

import { api, unwrap } from '@/shared/api/client';

import './reader.css';
import { WorkReading } from './WorkReading';

export { WorkReading };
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
  // The tab is named after the chapter and its book.
  const book = useQuery({
    queryKey: ['work', slug],
    queryFn: () => unwrap(api.GET('/api/v1/works/{slug}', { params: { path: { slug } } })),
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
      {book.data ? (
        <title>{`${query.data.title || `Розділ ${String(query.data.position)}`} — ${book.data.title} — Escapism`}</title>
      ) : null}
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
