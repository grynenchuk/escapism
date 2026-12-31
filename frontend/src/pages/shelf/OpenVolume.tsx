import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, ChevronLeft, ChevronRight, List, X } from 'lucide-react';
import {
  type CSSProperties,
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { Link } from 'react-router';

import { UserBadge } from '@/features/economy/Cosmetics';
import { Avatar } from '@/features/shell/AppShell';
import { WorkDiscussion } from '@/features/social/WorkDiscussion';
import { type Align, alignClass } from '@/features/works/align';
import { WorkActions } from '@/features/works/WorkActions';
import '@/pages/reader/verse.css';
import { isPoetry } from '@/pages/reader/leafKind';
import { api, unwrap } from '@/shared/api/client';
import { ErrorState } from '@/shared/components/ErrorState';
import { Skeleton } from '@/shared/components/Loader';
import { RichPreview, RichText } from '@/shared/components/RichText';
import { plural } from '@/shared/lib/plural';

import { SpineFace } from './SpineFace';
import { dress, look, spineOf, startsWithTitle, type Work } from './volumes';

const published = new Intl.DateTimeFormat('uk-UA', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

interface Leaf {
  key: string;
  title: string;
  position: number;
}

/** How long the volume that landed melts into its spine on the shelf: the transition of `.tome.is-landed`. */
const LAND_MS = 200;

/** Pulled down by more than this, the volume goes back to the shelf. */
const PULL_PX = 90;

/** Tells the styles where on the screen the volume stands, so that it flies from there and back. */
function aimAtShelf(dialog: HTMLDialogElement, slug: string) {
  const spine = spineOf(slug);
  // The place, not the spine: a spine under the cursor is already turned out of it.
  const place = spine?.parentElement;
  if (!spine || !place) return;
  const height = spine.offsetHeight;
  const slot = place.getBoundingClientRect();
  const book = dialog.getBoundingClientRect();
  const size = height / Math.max(book.height, 1);
  const set = (name: string, value: string | null) => {
    dialog.style.setProperty(name, value);
  };
  set('--grow', String(1 / size));
  set('--depth', `${String(spine.offsetWidth / size)}px`);
  const seen = slot.bottom > 0 && slot.top < window.innerHeight;
  const { paddingBottom, paddingRight } = getComputedStyle(place);
  const middle = slot.bottom - parseFloat(paddingBottom) - height / 2;
  const centre = slot.right - parseFloat(paddingRight) - spine.offsetWidth / 2;
  set('--from-x', seen ? `${String(centre - book.left - book.width / 2)}px` : null);
  set('--from-y', seen ? `${String(middle - book.top - book.height / 2)}px` : null);
  set('--from-size', seen ? String(size) : null);

  // On a phone the front cover faces the reader. It keeps its proportions on the way: as wide as the
  // screen or as tall, whichever comes first, from the left edge, where it is hinged.
  const wide = Math.min(book.width, (book.height * spine.offsetWidth) / height);
  const cover = wide / spine.offsetWidth;
  const aside = (book.width - wide) / 2;
  set('--cover', String(cover));
  set('--cover-wide', `${String(spine.offsetWidth)}px`);
  set('--cover-tall', `${String(height)}px`);
  set('--crop-x', `${String(book.width - wide)}px`);
  set('--crop-y', `${String((book.height - height * cover) / 2)}px`);
  set('--aside', `${String(aside)}px`);
  set('--from-cover', seen ? String(1 / cover) : null);
  set(
    '--from-cover-x',
    seen ? `${String(centre - book.left - book.width / 2 + aside / cover)}px` : null,
  );
}

/**
 * A volume taken off the shelf. On a wide screen it lies open: the title and the contents on the left
 * page, the work on the right, as a post with its reactions and comments. A phone shows one page at a
 * time. Built on <dialog>: the focus stays inside and Escape puts the volume back.
 */
export function OpenVolume({
  work,
  page,
  back,
  onTurn,
  onClose,
}: {
  work: Work;
  /** The open chapter of a book; null shows the work itself. */
  page: string | null;
  /** The address of the shelf with this volume open, for the way back from the work's own page. */
  back: string;
  onTurn: (key: string | null) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const text = useQuery({
    queryKey: ['work', work.slug],
    queryFn: () =>
      unwrap(api.GET('/api/v1/works/{slug}', { params: { path: { slug: work.slug } } })),
  });
  const leaves: Leaf[] = (text.data?.chapters ?? []).map(({ position, title }) => ({
    key: String(position),
    title: title || `Розділ ${String(position)}`,
    position,
  }));
  const count = leaves.length;
  const at = leaves.findIndex((leaf) => leaf.key === page);
  const leaf = leaves[at];
  const previous = leaves[at - 1];
  const next = leaf ? leaves[at + 1] : undefined;

  // A sheet goes over with every turn; the number starts its animation anew.
  const [sheet, setSheet] = useState({ count: 0, back: false });
  const turnTo = useCallback(
    (key: string, back: boolean) => {
      setSheet(({ count }) => ({ count: count + 1, back }));
      onTurn(key);
    },
    [onTurn],
  );

  // The volume goes back to its place before the window closes.
  const putAway = useCallback(() => {
    const dialog = ref.current;
    if (!dialog || dialog.classList.contains('is-leaving')) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      dialog.close();
      return;
    }
    aimAtShelf(dialog, work.slug);
    dialog.classList.add('is-leaving');
    // The spine shows up under the volume before the volume is gone, or the place blinks empty.
    const land = () => {
      dialog.classList.add('is-landed');
      window.setTimeout(() => {
        dialog.close();
      }, LAND_MS);
    };
    // The flight itself says when it is over: on a busy computer a timer runs ahead of it.
    const flight = dialog.querySelector('.tome-book')?.getAnimations() ?? [];
    void Promise.allSettled(flight.map(({ finished }) => finished)).then(land);
  }, [work.slug]);

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    aimAtShelf(dialog, work.slug);
    // A click beside the book lands on the dialog itself.
    const outside = (event: MouseEvent) => {
      if (event.target === dialog) putAway();
    };
    const escape = (event: Event) => {
      event.preventDefault();
      putAway();
    };
    dialog.addEventListener('click', outside);
    dialog.addEventListener('cancel', escape);
    return () => {
      dialog.removeEventListener('click', outside);
      dialog.removeEventListener('cancel', escape);
    };
  }, [work.slug, putAway]);

  // On a phone the volume follows the finger that pulls it down by its bar, and goes back to the shelf.
  useEffect(() => {
    const dialog = ref.current;
    const bar = dialog?.querySelector<HTMLElement>('.tome-bar');
    if (!dialog || !bar) return;
    let from: number | null = null;
    let pulled = 0;
    const onStart = (event: TouchEvent) => {
      from = event.touches.length === 1 ? (event.touches[0]?.clientY ?? null) : null;
      pulled = 0;
      // The arrows and swipes of the pages do not hear this finger.
      event.stopPropagation();
    };
    const onMove = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (from === null || !touch) return;
      pulled = Math.max(0, touch.clientY - from);
      dialog.style.transition = 'none';
      dialog.style.translate = `0 ${String(pulled)}px`;
    };
    const onEnd = () => {
      if (from === null) return;
      from = null;
      dialog.style.transition = '';
      // It flies to the shelf from where the finger left it.
      if (pulled > PULL_PX) putAway();
      else dialog.style.translate = '';
    };
    bar.addEventListener('touchstart', onStart, { passive: true });
    bar.addEventListener('touchmove', onMove, { passive: true });
    bar.addEventListener('touchend', onEnd);
    bar.addEventListener('touchcancel', onEnd);
    return () => {
      bar.removeEventListener('touchstart', onStart);
      bar.removeEventListener('touchmove', onMove);
      bar.removeEventListener('touchend', onEnd);
      bar.removeEventListener('touchcancel', onEnd);
    };
  }, [putAway]);

  // Pages turn with the arrow keys and with a swipe across the page.
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const turn = (to: Leaf | undefined) => {
      if (to) turnTo(to.key, to === previous);
    };
    let start: { x: number; y: number } | null = null;
    const onKey = (event: KeyboardEvent) => {
      // In a comment the arrows move the cursor.
      if ((event.target as Element).closest('input, textarea, [contenteditable]')) return;
      if (event.key === 'ArrowRight') turn(next);
      if (event.key === 'ArrowLeft') turn(previous);
    };
    const onStart = (event: TouchEvent) => {
      const touch = event.touches.length === 1 ? event.touches[0] : undefined;
      start = touch ? { x: touch.clientX, y: touch.clientY } : null;
    };
    const onEnd = (event: TouchEvent) => {
      const touch = event.changedTouches[0];
      // Selecting lines also drags a finger across the page.
      if (!start || !touch || window.getSelection()?.toString()) return;
      const across = touch.clientX - start.x;
      if (Math.abs(across) < 60 || Math.abs(across) < 2 * Math.abs(touch.clientY - start.y)) return;
      turn(across < 0 ? next : previous);
    };
    dialog.addEventListener('keydown', onKey);
    dialog.addEventListener('touchstart', onStart, { passive: true });
    dialog.addEventListener('touchend', onEnd, { passive: true });
    return () => {
      dialog.removeEventListener('keydown', onKey);
      dialog.removeEventListener('touchstart', onStart);
      dialog.removeEventListener('touchend', onEnd);
    };
  }, [next, previous, turnTo]);

  const { cloth, foil } = look(work);
  const book = work.format === 'book';

  return (
    <dialog
      ref={ref}
      className={`tome ${leaf || !book ? 'is-reading' : ''}`}
      style={{ '--cloth': cloth, '--foil': foil } as CSSProperties}
      aria-labelledby="tome-title"
      onClose={onClose}
    >
      <div
        className="tome-book"
        onAnimationEnd={({ target, currentTarget }) => {
          // Its own flight, not one of the pages in it.
          if (target === currentTarget && ref.current) ref.current.dataset.settled = '';
        }}
      >
        {/* A phone's top bar: the title stays in sight, and the volume is pulled down by it. */}
        <div className="tome-bar" aria-hidden="true">
          <span>{leaf?.title ?? work.title}</span>
        </div>
        <button
          type="button"
          className="tome-close"
          aria-label="Поставити на полицю"
          title="Поставити на полицю"
          onClick={putAway}
        >
          <X aria-hidden="true" size={20} />
        </button>

        <section className="tome-page tome-left" aria-label="Титул">
          <div className="tome-plate">
            <p>{work.category?.label ?? 'Твір'}</p>
            <span aria-hidden="true">❦</span>
            <h2 id="tome-title">{work.title}</h2>
            <em>{work.author.alias}</em>
            {leaves[0] && !leaf ? (
              <button
                type="button"
                className="tome-start"
                onClick={() => {
                  if (leaves[0]) turnTo(leaves[0].key, false);
                }}
              >
                Почати читати
              </button>
            ) : null}
          </div>
          {count ? (
            <>
              <h3 className="tome-count">
                Зміст · {count} {plural(count, 'розділ', 'розділи', 'розділів')}
              </h3>
              <ol className="tome-contents">
                {leaves.map((one, index) => (
                  <li key={one.key}>
                    <button
                      type="button"
                      aria-current={one.key === leaf?.key ? 'page' : undefined}
                      onClick={() => {
                        turnTo(one.key, index < at);
                      }}
                    >
                      <span>{one.title}</span>
                      <small>{one.position}</small>
                    </button>
                  </li>
                ))}
              </ol>
            </>
          ) : null}
        </section>

        <section className="tome-page tome-right" aria-label={leaf ? leaf.title : 'Твір'}>
          {leaf ? (
            <Chapter key={leaf.key} slug={work.slug} leaf={leaf} verse={isPoetry(work)} />
          ) : (
            <Post
              work={work}
              align={text.data?.align}
              lines={text.data?.line_align}
              back={back}
              onDeleted={onClose}
            >
              {text.isPending ? (
                <Skeleton count={2} variant="text" label="Розгортаємо сторінку…" />
              ) : null}
              {text.isError ? (
                <ErrorState
                  compact
                  title="Сторінка не відкрилась"
                  onRetry={() => void text.refetch()}
                />
              ) : null}
              {text.data?.body ? (
                <>
                  {startsWithTitle(text.data.body, work.title) ? null : <h3>{work.title}</h3>}
                  <div className="wk-lines">
                    <RichText text={text.data.body} />
                  </div>
                </>
              ) : text.data && work.summary ? (
                <RichPreview text={work.summary} />
              ) : null}
            </Post>
          )}
          {leaf ? (
            <nav className="tome-turn" aria-label="Сторінки книжки">
              <button
                type="button"
                disabled={!previous}
                aria-label="Попередній розділ"
                onClick={() => {
                  if (previous) turnTo(previous.key, true);
                }}
              >
                <ChevronLeft aria-hidden="true" size={22} />
              </button>
              <button
                type="button"
                onClick={() => {
                  onTurn(null);
                }}
              >
                <List aria-hidden="true" size={17} /> До титулу
              </button>
              <span aria-live="polite">
                {at + 1} з {count}
              </span>
              <button
                type="button"
                disabled={!next}
                aria-label="Наступний розділ"
                onClick={() => {
                  if (next) turnTo(next.key, false);
                }}
              >
                <ChevronRight aria-hidden="true" size={22} />
              </button>
            </nav>
          ) : null}
        </section>

        {sheet.count ? (
          <span
            key={sheet.count}
            className={`tome-sheet ${sheet.back ? 'is-back' : ''}`}
            aria-hidden="true"
          />
        ) : null}
        <span className="tome-spine" aria-hidden="true">
          <span {...dress(work)}>
            <SpineFace work={work} />
          </span>
        </span>
        <span className="tome-cover" aria-hidden="true">
          <strong>{work.title}</strong>
          <em>{work.author.alias}</em>
        </span>
      </div>
    </dialog>
  );
}

/** The work as a post: who wrote it and when, the text, what can be done with it, and the talk. */
function Post({
  work,
  align,
  lines,
  back,
  onDeleted,
  children,
}: {
  work: Work;
  align: Align | undefined;
  lines: Align | undefined;
  back: string;
  onDeleted: () => void;
  children: ReactNode;
}) {
  const scroll = useRef<HTMLElement>(null);
  const { alias, slug, appearance } = work.author;
  return (
    // Scrolls on its own, so the keyboard has to reach it.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
    <article ref={scroll} className="tome-scroll" tabIndex={0} aria-label={work.title}>
      <header className="tome-author">
        <Link to={`/authors/${slug}`}>
          <Avatar name={alias} size="sm" appearance={appearance} />
          <span>
            <strong>
              {alias}
              <UserBadge appearance={appearance} size={14} />
            </strong>
            <time dateTime={work.published_at}>
              {published.format(new Date(work.published_at))}
            </time>
          </span>
        </Link>
      </header>
      <div className={`tome-text ${isPoetry(work) ? 'is-verse' : ''} ${alignClass(align, lines)}`}>
        {children}
      </div>
      <WorkActions
        work={work}
        onDeleted={onDeleted}
        onDiscuss={() => {
          // Only the page scrolls: scrollIntoView would also shift the window around it.
          const page = scroll.current;
          const talk = page?.querySelector('#discussion');
          if (page && talk)
            page.scrollTo({
              top:
                page.scrollTop +
                talk.getBoundingClientRect().top -
                page.getBoundingClientRect().top,
              behavior: 'smooth',
            });
        }}
      />
      <Link className="tome-full" to={`/works/${work.slug}`} state={{ from: back }}>
        Сторінка твору <ArrowUpRight aria-hidden="true" size={15} />
      </Link>
      <WorkDiscussion
        slug={work.slug}
        guest={false}
        gate={() => undefined}
        quote={null}
        onClearQuote={() => undefined}
      />
    </article>
  );
}

function Chapter({
  slug,
  leaf: { title, position },
  verse,
}: {
  slug: string;
  leaf: Leaf;
  verse: boolean;
}) {
  const text = useQuery({
    queryKey: ['chapter', slug, position],
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/works/{slug}/chapters/{position}', {
          params: { path: { slug, position } },
        }),
      ),
  });
  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
    <article className="tome-scroll" tabIndex={0} aria-label={title}>
      <div
        className={`tome-text ${verse ? 'is-verse' : ''} ${alignClass(text.data?.align, text.data?.line_align)}`}
      >
        <h3>{title}</h3>
        {text.isPending ? (
          <Skeleton count={2} variant="text" label="Розгортаємо сторінку…" />
        ) : null}
        {text.isError ? (
          <ErrorState compact title="Розділ не відкрився" onRetry={() => void text.refetch()} />
        ) : null}
        {text.data?.body ? (
          <div className="wk-lines">
            <RichText text={text.data.body} />
          </div>
        ) : null}
      </div>
    </article>
  );
}
