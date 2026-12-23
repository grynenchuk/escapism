import './shelf.css';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bookmark, Shuffle } from 'lucide-react';
import {
  type CSSProperties,
  type PointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';

import { api, unwrap } from '@/shared/api/client';
import { ErrorState } from '@/shared/components/ErrorState';
import { Loader } from '@/shared/components/Loader';
import { SearchField } from '@/shared/components/SearchField';
import { plural } from '@/shared/lib/plural';

import { OpenVolume } from './OpenVolume';
import { Trinkets } from './Trinkets';
import { arrange, look, pairs, search, type Shelf, spineOf, type Work } from './volumes';

/** The most the API gives at once. */
const PART = 100;

/** Everything on the reader's shelf, the latest saved first. */
async function wholeShelf() {
  const part = (offset: number) =>
    unwrap(api.GET('/api/v1/me/shelf', { params: { query: { limit: PART, offset } } }));
  const first = await part(0);
  const rest = await Promise.all(
    Array.from({ length: Math.max(0, Math.ceil(first.total / PART) - 1) }, (_, index) =>
      part((index + 1) * PART),
    ),
  );
  return [first, ...rest].flatMap((page) => page.items);
}

/** The reader's own bookcase: what they saved "на полицю", each work a volume that opens in place. */
export function ShelfPage() {
  const [params, setParams] = useSearchParams();
  const { state } = useLocation() as { state: { taken?: boolean } | null };
  const navigate = useNavigate();
  const client = useQueryClient();
  const [term, setTerm] = useState('');

  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: () => unwrap(api.GET('/api/v1/categories')),
  });
  const saved = useQuery({ queryKey: ['shelf'], queryFn: wholeShelf });
  const shelves = useMemo(
    () => (saved.data && categories.data ? arrange(saved.data, categories.data) : null),
    [saved.data, categories.data],
  );
  const shown = useMemo(() => search(shelves ?? [], term), [shelves, term]);
  const paired = useMemo(() => pairs(shown), [shown]);
  const works = shown.flatMap((shelf) => shelf.works);

  // The open volume lives in the address, so "back" closes it.
  const openSlug = params.get('tome');
  const opened = openSlug ? saved.data?.find((work) => work.slug === openSlug) : undefined;
  const take = (work: Work) => {
    setParams({ tome: work.slug }, { state: { taken: true }, preventScrollReset: true });
  };
  /** Walks up to the volume first, so that it is seen leaving its place. */
  const fetchFromShelf = (work: Work) => {
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    spineOf(work.slug)?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'center' });
    window.setTimeout(
      () => {
        take(work);
      },
      calm ? 0 : 750,
    );
  };
  const turn = useCallback(
    (page: string | null) => {
      setParams(
        { ...(openSlug ? { tome: openSlug } : {}), ...(page ? { page } : {}) },
        { replace: true, state, preventScrollReset: true },
      );
    },
    [setParams, openSlug, state],
  );
  const putBack = () => {
    // A volume taken off the shelf while it was open leaves only now.
    void client.refetchQueries({ queryKey: ['shelf'], stale: true });
    if (state?.taken) void navigate(-1);
    else setParams({}, { replace: true, preventScrollReset: true });
  };

  return (
    <div className="bc">
      <title>Моя полиця — Escapism</title>
      <header className="bc-head">
        <div>
          <h1>Моя полиця</h1>
          <p>Тут стоїть усе, що ти зберігаєш на полицю. Торкнись корінця, щоб розгорнути.</p>
        </div>
        <div className="bc-tools">
          <SearchField
            label="Пошук у шафі"
            placeholder="Назва або автор"
            value={term}
            onChange={setTerm}
          />
          <button
            type="button"
            className="bc-random"
            disabled={!works.length}
            onClick={() => {
              const work = works[Math.floor(Math.random() * works.length)];
              if (work) fetchFromShelf(work);
            }}
          >
            <Shuffle aria-hidden="true" size={17} /> Навмання
          </button>
        </div>
      </header>

      {shown.length > 1 ? (
        <nav className="bc-jump" aria-label="Полиці">
          {shown.map((shelf) => (
            <button
              type="button"
              key={shelf.id}
              onClick={() => {
                const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                document
                  .getElementById(`shelf-${shelf.id}`)
                  ?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth' });
              }}
            >
              {shelf.label}
            </button>
          ))}
        </nav>
      ) : null}

      <p className="sr-only" aria-live="polite">
        {shelves && term.trim()
          ? `${String(works.length)} ${plural(works.length, 'том', 'томи', 'томів')}`
          : ''}
      </p>

      {saved.isError || categories.isError ? (
        <ErrorState
          title="Шафа не відчинилась"
          onRetry={() => {
            void saved.refetch();
            void categories.refetch();
          }}
        />
      ) : !shelves ? (
        <Loader full label="Розставляємо томи…" />
      ) : (
        <div className="bc-case" onPointerMove={carryLight}>
          <div className="bc-cornice" aria-hidden="true" />
          <div className="bc-shelves">
            {shown.map((shelf, at) => (
              <Compartment
                key={shelf.id}
                shelf={shelf}
                at={at}
                half={paired.has(shelf.id)}
                openSlug={opened?.slug}
                onTake={take}
              />
            ))}
            {shown.length ? null : (
              <div className="bc-shelf is-lit">
                <div className="bc-plate">
                  <span>{term.trim() ? 'Не знайшлося' : 'Поки порожньо'}</span>
                </div>
                <div className="bc-none">
                  {term.trim() ? (
                    <p>Такого твору на твоїй полиці немає.</p>
                  ) : (
                    <>
                      <p>
                        Тут стоятимуть твори, які ти збережеш. Натисни{' '}
                        <Bookmark role="img" aria-label="закладку" size={18} /> біля твору, і він
                        стане на полицю.
                      </p>
                      <Link to="/read">Знайти перший твір</Link>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
          <div className="bc-plinth" aria-hidden="true" />
          <div className="bc-air" aria-hidden="true">
            <span className="bc-lantern" />
          </div>
        </div>
      )}

      {opened ? (
        <OpenVolume
          key={opened.slug}
          work={opened}
          page={params.get('page')}
          back={`/shelf?${params.toString()}`}
          onTurn={turn}
          onClose={putBack}
        />
      ) : null}
    </div>
  );
}

/** A warm light goes over the shelves with the cursor. Moved by the compositor, without a render. */
function carryLight(event: PointerEvent<HTMLElement>) {
  if (event.pointerType !== 'mouse') return;
  const box = event.currentTarget.getBoundingClientRect();
  event.currentTarget.style.setProperty('--x', `${String(event.clientX - box.left)}px`);
  event.currentTarget.style.setProperty('--y', `${String(event.clientY - box.top)}px`);
}

/** One genre. Its lamp comes on, and its books take their places, when the reader gets to it. */
function Compartment({
  shelf,
  at,
  half,
  openSlug,
  onTake,
}: {
  shelf: Shelf;
  at: number;
  /** Shares the width with another short shelf, where the monitor has room. */
  half: boolean;
  openSlug: string | undefined;
  onTake: (work: Work) => void;
}) {
  const ref = useRef<HTMLElement>(null);
  const [lit, setLit] = useState(() => typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    const section = ref.current;
    if (!section || lit) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setLit(true);
      },
      { rootMargin: '0px 0px -12% 0px' },
    );
    observer.observe(section);
    return () => {
      observer.disconnect();
    };
  }, [lit]);
  return (
    <section
      ref={ref}
      id={`shelf-${shelf.id}`}
      className={`bc-shelf ${lit ? 'is-lit' : ''} ${half ? 'is-half' : ''}`}
      aria-labelledby={`plate-${shelf.id}`}
    >
      <h2 id={`plate-${shelf.id}`} className="bc-plate">
        <span>{shelf.label}</span>
      </h2>
      <ul className="bc-row">
        {shelf.works.map((work, index) => (
          <Spine
            key={work.id}
            work={work}
            index={index}
            out={work.slug === openSlug}
            onTake={() => {
              onTake(work);
            }}
          />
        ))}
        <Trinkets at={at} />
      </ul>
    </section>
  );
}

function Spine({
  work,
  index,
  out,
  onTake,
}: {
  work: Work;
  index: number;
  /** Being read: its place on the shelf is empty. */
  out: boolean;
  onTake: () => void;
}) {
  const { cloth, foil, style, height, width } = look(work);
  const { title, author, minutes } = work;
  return (
    <li className="bc-slot" style={{ '--at': Math.min(index, 24) } as CSSProperties}>
      <button
        type="button"
        data-volume={work.slug}
        className={`bc-spine is-${style} ${out ? 'is-out' : ''}`}
        style={
          {
            '--cloth': cloth,
            '--foil': foil,
            '--tall': height,
            '--thick': `${String(width)}rem`,
            '--letters': Math.max(title.length, 6),
          } as CSSProperties
        }
        aria-haspopup="dialog"
        aria-label={`${title}, ${author.alias}`}
        title={`${title} · ${author.alias}`}
        onClick={onTake}
      >
        <span className="bc-name">
          <strong>{title}</strong>
          <em>{author.alias}</em>
        </span>
        <small>{work.format === 'book' ? '❦' : `${String(minutes)}′`}</small>
        <span className="bc-side" aria-hidden="true" />
      </button>
    </li>
  );
}
