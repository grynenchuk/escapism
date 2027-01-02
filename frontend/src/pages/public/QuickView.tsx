import './quick-view.css';

import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Clock, Eye, X } from 'lucide-react';
import { type ReactNode, useEffect, useRef } from 'react';
import { Link } from 'react-router';

import { WorkFrame } from '@/features/works/WorkFrame';
import { useShownViews } from '@/features/works/views';
import { UserBadge } from '@/features/economy/Cosmetics';
import { Avatar } from '@/features/shell/AppShell';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { ErrorState } from '@/shared/components/ErrorState';
import { Skeleton } from '@/shared/components/Loader';
import { RichPreview, RichText } from '@/shared/components/RichText';
import { BookFace } from '@/pages/public/BookFace';
import { Leaf } from '@/pages/reader/Leaf';

type Work = components['schemas']['WorkCard'];

/** A tap this soon after the window opened was meant for the card under it. */
const DOUBLE_TAP = 450;

/**
 * Lets the window go down before it closes. Closing through the dialog gives the focus back to the
 * button that opened it.
 */
function leave(dialog: HTMLDialogElement) {
  if (dialog.classList.contains('is-leaving')) return;
  dialog.classList.add('is-leaving');
  // None with "reduce motion": then it closes at once.
  const moving = 'getAnimations' in dialog ? dialog.getAnimations() : [];
  void Promise.allSettled(moving.map((one) => one.finished)).then(() => {
    dialog.close();
  });
}

/**
 * A look at a work without leaving the list. The card already knows the title and the author, so they
 * show at once; the text arrives under them. Built on <dialog>: focus is kept inside, Escape closes it.
 */
export function QuickView({
  work,
  to,
  state,
  showAuthor = true,
  actions,
  children,
  onClose,
}: {
  work: Work;
  /** Where the whole work opens. */
  to: string;
  /** Passed along with the links, so the work knows where it was opened from. */
  state?: unknown;
  /** Not needed where every work is by the same author. */
  showAuthor?: boolean;
  /** What can be done with the work, beside the way to all of it. */
  actions?: ReactNode;
  /** What follows the text, once it is here. */
  children?: ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const query = useQuery({
    queryKey: ['work', work.slug],
    queryFn: () =>
      unwrap(api.GET('/api/v1/works/{slug}', { params: { path: { slug: work.slug } } })),
  });

  const book = work.format === 'book';
  // A book has no text of its own: the look inside is the start of its first chapter.
  const first = book ? query.data?.chapters[0] : undefined;
  const opening = useQuery({
    queryKey: ['chapter', work.slug, first?.position],
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/works/{slug}/chapters/{position}', {
          params: { path: { slug: work.slug, position: first?.position ?? 1 } },
        }),
      ),
    enabled: Boolean(first),
  });

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    const opened = performance.now();
    let pressed: EventTarget | null = null;
    const press = (event: Event) => {
      pressed = event.target;
    };
    // A click on the backdrop lands on the dialog itself. The second tap of a double one also does, right
    // after the window opened, and so does the end of a selection dragged out of the text: neither closes.
    const outside = (event: MouseEvent) => {
      if (event.target !== dialog || pressed !== dialog) return;
      if (performance.now() - opened > DOUBLE_TAP) leave(dialog);
    };
    const cancel = (event: Event) => {
      if (event.target !== dialog) return;
      event.preventDefault();
      leave(dialog);
    };
    dialog.addEventListener('pointerdown', press);
    dialog.addEventListener('click', outside);
    dialog.addEventListener('cancel', cancel);
    return () => {
      dialog.removeEventListener('pointerdown', press);
      dialog.removeEventListener('click', outside);
      dialog.removeEventListener('cancel', cancel);
    };
  }, []);

  const views = useShownViews(query.data ?? work);
  const { alias, slug, appearance } = work.author;
  return (
    <dialog ref={ref} className="qv" aria-labelledby="qv-title" onClose={onClose}>
      <div className="qv-box">
        <div className="qv-face">
          {book ? (
            <BookFace work={work} className="qv-leaf" />
          ) : (
            <Leaf work={work} className="qv-leaf" />
          )}
          <button
            type="button"
            className="qv-close"
            aria-label="Закрити"
            onClick={() => {
              if (ref.current) leave(ref.current);
            }}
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
              <Eye role="img" aria-label="Перегляди" size={14} /> {views}
            </span>
          </p>
          <h2 id="qv-title">{work.title}</h2>
          {showAuthor ? (
            <Link to={`/authors/${slug}`} className="qv-author" onClick={onClose}>
              <Avatar name={alias} size="sm" appearance={appearance} />
              <strong>
                {alias}
                <UserBadge appearance={appearance} size={14} />
              </strong>
            </Link>
          ) : null}
          {work.summary ? (
            <p className="qv-summary">
              <RichPreview text={work.summary} />
            </p>
          ) : null}

          {query.isPending ? <Skeleton variant="text" count={3} label="Відкриваємо твір…" /> : null}
          {query.isError ? (
            <ErrorState
              compact
              title="Текст не завантажився"
              onRetry={() => void query.refetch()}
            />
          ) : null}
          {query.data?.body ? (
            <div className="qv-prose">
              <WorkFrame frame={query.data.frame}>
                <RichText text={query.data.body} compact />
              </WorkFrame>
            </div>
          ) : null}
          {query.data?.chapters.length ? <h3 className="qv-part">Зміст</h3> : null}
          {query.data?.chapters.length ? (
            <ol className="qv-chapters">
              {query.data.chapters.map((chapter) => (
                <li key={chapter.id}>
                  <Link
                    to={`/works/${work.slug}/chapters/${String(chapter.position)}`}
                    state={state}
                    onClick={onClose}
                  >
                    {chapter.title || `Розділ ${String(chapter.position)}`}
                  </Link>
                </li>
              ))}
            </ol>
          ) : null}
          {book && query.data && !query.data.chapters.length && !query.data.body ? (
            <p className="qv-empty">Розділів ще немає: книжка тільки пишеться.</p>
          ) : null}
          {first && opening.data?.body ? (
            <>
              <h3 className="qv-part">
                Початок · {first.title || `Розділ ${String(first.position)}`}
              </h3>
              <div className="qv-prose">
                <WorkFrame frame={opening.data.frame}>
                  <RichText text={opening.data.body} compact />
                </WorkFrame>
              </div>
            </>
          ) : null}
          {first && opening.isPending ? (
            <Skeleton variant="text" count={3} label="Гортаємо книжку…" />
          ) : null}
          {query.isPending || (first && opening.isPending) ? null : children}
        </div>

        <footer className="qv-foot">
          {actions}
          <Link
            to={to}
            state={state}
            preventScrollReset={!state}
            className="qv-read"
            onClick={onClose}
          >
            {book ? 'Читати книжку' : 'Читати повністю'} <ArrowRight aria-hidden="true" size={16} />
          </Link>
        </footer>
      </div>
    </dialog>
  );
}
