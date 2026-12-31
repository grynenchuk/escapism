import { useQuery } from '@tanstack/react-query';
import { Link, useLocation, useParams } from 'react-router';

import { useReadingReport } from '@/features/tracking/useReadingReport';
import { alignClass } from '@/features/works/align';
import { WorkFrame } from '@/features/works/WorkFrame';
import { isPoetry } from '@/pages/reader/leafKind';
import { api, unwrap } from '@/shared/api/client';

import './reader.css';
import './verse.css';
import { WorkReading } from './WorkReading';

export { WorkReading };
import { Loader } from '@/shared/components/Loader';
import { ErrorState } from '@/shared/components/ErrorState';
import { RichText } from '@/shared/components/RichText';

export function WorkPage() {
  const { slug = '' } = useParams();
  // Where the reader came from: an author's page leads back to itself, the bookcase to the open volume, everything else to the catalogue.
  const from = (useLocation().state as { from?: string } | null)?.from;
  return (
    <div className="reader-page reader-reading">
      {from?.startsWith('/authors/') ? (
        <WorkReading slug={slug} back={from} backLabel="До сторінки автора" />
      ) : from?.startsWith('/shelf') ? (
        <WorkReading slug={slug} back={from} backLabel="До полиці" />
      ) : (
        <WorkReading slug={slug} back="/read" />
      )}
    </div>
  );
}

export function ChapterPage() {
  const { slug = '', position = '' } = useParams();
  const chapterNumber = Number(position);
  // Carried through the chapters, so the contents page still knows the way back.
  const state: unknown = useLocation().state;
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

  useReadingReport(slug, '.reader-prose', Boolean(query.data));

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
      <Link className="reader-back" to={`/works/${slug}`} state={state}>
        ← До змісту
      </Link>
      <header>
        <p className="reader-kicker">РОЗДІЛ {query.data.position}</p>
        <h1>{query.data.title}</h1>
      </header>
      <article
        className={`reader-prose ${book.data && isPoetry(book.data) ? 'is-verse' : ''} ${alignClass(query.data.align, query.data.line_align)}`}
      >
        <WorkFrame frame={query.data.frame}>
          <div className="wk-lines">
            <RichText text={query.data.body} compact />
          </div>
        </WorkFrame>
      </article>
      <Link className="reader-back" to={`/works/${slug}`} state={state}>
        До змісту твору →
      </Link>
    </div>
  );
}
