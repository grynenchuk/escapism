import './quick-view.css';

import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Clock, Eye, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link } from 'react-router';

import { UserBadge } from '@/features/economy/Cosmetics';
import { Avatar } from '@/features/shell/AppShell';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { ErrorState } from '@/shared/components/ErrorState';
import { Skeleton } from '@/shared/components/Loader';
import { RichText } from '@/shared/components/RichText';
import { Leaf } from '@/pages/reader/Leaf';

type Work = components['schemas']['WorkCard'];

/**
 * A look at a work without leaving the list. The card already knows the title and the author, so they
 * show at once; the text arrives under them. Built on <dialog>: focus is kept inside, Escape closes it.
 */
export function QuickView({
  work,
  to,
  onClose,
}: {
  work: Work;
  /** Where the whole work opens. */
  to: string;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const query = useQuery({
    queryKey: ['work', work.slug],
    queryFn: () =>
      unwrap(api.GET('/api/v1/works/{slug}', { params: { path: { slug: work.slug } } })),
  });

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    // A click on the backdrop lands on the dialog itself. Closing through the dialog gives the
    // focus back to the button that opened it.
    const outside = (event: MouseEvent) => {
      if (event.target === dialog) dialog.close();
    };
    dialog.addEventListener('click', outside);
    return () => {
      dialog.removeEventListener('click', outside);
    };
  }, []);

  const { alias, slug, appearance } = work.author;
  return (
    <dialog ref={ref} className="qv" aria-labelledby="qv-title" onClose={onClose}>
      <div className="qv-box">
        <div className="qv-face">
          <Leaf work={work} className="qv-leaf" />
          <button
            type="button"
            className="qv-close"
            aria-label="Закрити"
            onClick={() => ref.current?.close()}
          >
            <X aria-hidden="true" size={20} />
          </button>
        </div>

        <div className="qv-scroll">
          <p className="qv-kicker">
            <span className="qv-chip">{work.category?.label ?? 'Твір'}</span>
            <span>
              <Clock aria-hidden="true" size={14} /> {work.minutes} хв
            </span>
            <span title="Перегляди">
              <Eye role="img" aria-label="Перегляди" size={14} />{' '}
              {query.data?.view_count ?? work.view_count}
            </span>
          </p>
          <h2 id="qv-title">{work.title}</h2>
          <Link to={`/authors/${slug}`} className="qv-author" onClick={onClose}>
            <Avatar name={alias} size="sm" appearance={appearance} />
            <strong>
              {alias}
              <UserBadge appearance={appearance} size={14} />
            </strong>
          </Link>
          {work.summary ? <p className="qv-summary">{work.summary}</p> : null}

          {query.isPending ? <Skeleton count={3} label="Відкриваємо твір…" /> : null}
          {query.isError ? (
            <ErrorState
              compact
              title="Текст не завантажився"
              onRetry={() => void query.refetch()}
            />
          ) : null}
          {query.data?.body ? (
            <div className="qv-prose">
              <RichText text={query.data.body} />
            </div>
          ) : null}
          {query.data?.chapters.length ? (
            <ol className="qv-chapters">
              {query.data.chapters.map((chapter) => (
                <li key={chapter.id}>
                  <Link
                    to={`/works/${work.slug}/chapters/${String(chapter.position)}`}
                    onClick={onClose}
                  >
                    {chapter.title || `Розділ ${String(chapter.position)}`}
                  </Link>
                </li>
              ))}
            </ol>
          ) : null}
        </div>

        <footer className="qv-foot">
          <Link to={to} preventScrollReset className="qv-read" onClick={onClose}>
            Читати повністю <ArrowRight aria-hidden="true" size={16} />
          </Link>
        </footer>
      </div>
    </dialog>
  );
}
