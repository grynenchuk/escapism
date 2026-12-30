import './tinder.css';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, BookOpen, RotateCcw, Undo2, X } from 'lucide-react';
import { type CSSProperties, type PointerEvent, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';

import { LikeHeart } from '@/features/works/LikeHeart';
import { useMe } from '@/features/auth/session';

import { UserBadge } from '@/features/economy/Cosmetics';
import { Avatar, hue } from '@/features/shell/AppShell';
import { SystemPanel } from '@/features/shell/SystemPanel';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { Loader } from '@/shared/components/Loader';
import { smooth } from '@/shared/lib/smooth';
import { RichPreview, RichText } from '@/shared/components/RichText';

type Work = components['schemas']['AuthorWorkCard'];

/*
 * Literary Tinder: one text at a time — like it, read it or turn to the next. Swipe the card, use the
 * buttons, or the keys (→ like, ← next, ↑ read, Z back). One's own works and those
 * already liked are not dealt; what was only turned past comes back after a reshuffle and can be liked then.
 * What was seen stays on this device; the like itself is the work's, as on its page.
 */

const KEY = 'escapism.tinder';
const THRESHOLD = 100;
/** How long a card takes to leave. */
const FLIGHT = 220;

interface Saved {
  seen: Record<string, true | string>;
  /** Order of texts turned past, newest last: what "Повернути" takes back. */
  order?: string[];
}

function load(): Saved {
  try {
    return { seen: {}, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Saved>) };
  } catch {
    return { seen: {} };
  }
}

function plural(n: number, one: string, few: string, many: string) {
  const a = n % 10;
  const b = n % 100;
  if (a === 1 && b !== 11) return one;
  if (a >= 2 && a <= 4 && (b < 12 || b > 14)) return few;
  return many;
}

const openingOf = (slug: string) => ({
  queryKey: ['work-opening', slug],
  queryFn: () => unwrap(api.GET('/api/v1/works/{slug}/opening', { params: { path: { slug } } })),
  staleTime: Infinity,
});

export function LiteraryTinder({
  works,
  onMore,
  onLiked,
}: {
  works: Work[];
  /** Brings more texts; absent when there are no more. */
  onMore?: (() => void) | undefined;
  onLiked?: (slug: string) => void;
}) {
  const [saved, setSaved] = useState(load);
  const [drag, setDrag] = useState({ x: 0, y: 0, active: false });
  // Which way the card is flying off: -1 left, 1 right, 0 it stays.
  const [leaving, setLeaving] = useState<-1 | 0 | 1>(0);
  const [reading, setReading] = useState(false);
  // A text chosen from the queue (or brought back) goes to the top of the deck.
  const [picked, setPicked] = useState<string | null>(null);
  // Phones have no room beside the deck: the queue and the shelf open in a panel.
  const [browsing, setBrowsing] = useState(false);
  const start = useRef({ x: 0, y: 0 });
  const pointer = useRef({ x: 0, y: 0 });
  const moveFrame = useRef<number | null>(null);

  const me = useMe().data;
  const navigate = useNavigate();
  const client = useQueryClient();
  // A liked text stays only when «Назад» has just brought it back.
  const dealt = works.filter(
    (work) => work.author.slug !== me?.slug && (!work.liked || work.id === picked),
  );
  const unseen = dealt.filter((work) => !(work.id in saved.seen));
  const deck = [
    ...unseen.filter((work) => work.id === picked),
    ...unseen.filter((work) => work.id !== picked),
  ];
  const top = deck[0];
  const order = saved.order ?? [];
  const lastId = order.at(-1);

  // The next texts are asked for before the deck runs out.
  const short = deck.length < 5;
  useEffect(() => {
    if (short) onMore?.();
  }, [short, onMore]);

  // The card shows the text as it was written, line by line; the next one is ready before its turn.
  const opening = useQuery({ ...openingOf(top?.slug ?? ''), enabled: Boolean(top) });
  const next = deck[1]?.slug;
  useQuery({ ...openingOf(next ?? ''), enabled: Boolean(next) });

  // How far the reader is towards the next reward.
  const reward = useQuery({
    queryKey: ['tinder'],
    queryFn: () => unwrap(api.GET('/api/v1/me/tinder')),
    enabled: Boolean(me),
  });
  const like = useMutation({
    // However fast the hand, the likes go one at a time.
    scope: { id: 'tinder-like' },
    meta: { free: true },
    mutationFn: async (slug: string) => {
      const answer = unwrap(
        api.PUT('/api/v1/works/{slug}/tinder-like', { params: { path: { slug } } }),
      );
      // The card flies off first: taken out of the deck by a quick answer, it would vanish midway.
      await new Promise((done) => window.setTimeout(done, FLIGHT + 30));
      return answer;
    },
    onSuccess: (data, slug) => {
      client.setQueryData(['tinder'], data);
      onLiked?.(slug);
      if (data.rewarded) void client.invalidateQueries({ queryKey: ['wallet'] });
      client.setQueryData<components['schemas']['WorkMarks']>(
        ['work-marks', slug],
        (marks) => marks && { ...marks, liked: true },
      );
    },
  });
  // The deck says it of every work it deals.
  const liked = top?.liked ?? false;
  const canLike = Boolean(top) && !liked;
  const [given, setGiven] = useState('');

  const store = (next: Saved) => {
    setSaved(next);
    localStorage.setItem(KEY, JSON.stringify(next));
  };

  const turn = (way: -1 | 1) => {
    if (!top || leaving) return;
    setReading(false);
    setLeaving(way);
    window.setTimeout(() => {
      store({
        seen: { ...saved.seen, [top.id]: true },
        order: [...(saved.order ?? []), top.id].slice(-50),
      });
      setLeaving(0);
      setDrag({ x: 0, y: 0, active: false });
    }, FLIGHT);
  };

  const undo = () => {
    if (!lastId || leaving) return;
    const seen = Object.fromEntries(Object.entries(saved.seen).filter(([id]) => id !== lastId));
    store({ seen, order: order.slice(0, -1) });
    setPicked(lastId);
    setReading(false);
  };

  const love = () => {
    if (!top || !canLike || leaving) return;
    if (!me) {
      void navigate('/sign-in?next=%2Fdiscover');
      return;
    }
    like.mutate(top.slug);
    turn(1);
  };

  // Keys for those at a keyboard; ignored while typing. Rebound each render to see the current card.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (target.closest('input, textarea, [contenteditable="true"]')) return;
      if (event.metaKey || event.ctrlKey || event.altKey || browsing) return;
      // Where there is nothing to like, → turns on as ← does.
      if (event.key === 'ArrowRight')
        (canLike
          ? love
          : () => {
              turn(1);
            })();
      else if (event.key === 'ArrowLeft') turn(-1);
      else if (event.key === 'ArrowUp' && top) {
        event.preventDefault();
        smooth(() => {
          setReading((open) => !open);
        });
      } else if (event.key === 'z' || event.key === 'я' || event.key === 'Backspace') undo();
      else return;
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  });

  const onDown = (event: PointerEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).closest('a,button')) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    start.current = { x: event.clientX, y: event.clientY };
    pointer.current = start.current;
    setDrag({ x: 0, y: 0, active: true });
  };
  const onMove = (event: PointerEvent<HTMLElement>) => {
    if (!drag.active) return;
    pointer.current = { x: event.clientX, y: event.clientY };
    if (moveFrame.current !== null) return;
    moveFrame.current = window.requestAnimationFrame(() => {
      moveFrame.current = null;
      setDrag({
        x: pointer.current.x - start.current.x,
        y: (pointer.current.y - start.current.y) * 0.2,
        active: true,
      });
    });
  };
  const onUp = () => {
    if (!drag.active) return;
    if (moveFrame.current !== null) {
      window.cancelAnimationFrame(moveFrame.current);
      moveFrame.current = null;
    }
    const x = pointer.current.x - start.current.x;
    const y = pointer.current.y - start.current.y;
    if (x > THRESHOLD && canLike) love();
    else if (Math.abs(x) > THRESHOLD) turn(x > 0 ? 1 : -1);
    else {
      // A tap without a swipe opens the text.
      if (Math.abs(x) < 6 && Math.abs(y) < 6)
        smooth(() => {
          setReading(true);
        });
      setDrag({ x: 0, y: 0, active: false });
    }
  };

  // The browser took the finger over to scroll the text: neither a swipe nor a tap.
  const onCancel = () => {
    if (moveFrame.current !== null) window.cancelAnimationFrame(moveFrame.current);
    moveFrame.current = null;
    setDrag({ x: 0, y: 0, active: false });
  };

  const lean = Math.max(-1, Math.min(1, drag.x / THRESHOLD));
  const cardStyle = {
    '--x': leaving ? `${String(leaving * 120)}%` : `${String(drag.x)}px`,
    '--y': `${String(drag.y)}px`,
    '--r': `${String(leaving ? leaving * 6 : lean * 4)}deg`,
    '--like': canLike ? String(Math.max(0, lean)) : '0',
    '--h': top ? hue(top.title) : 30,
  } as CSSProperties;

  const reset = () => {
    store({ seen: {}, order: [] });
    setPicked(null);
  };

  const shelf = (
    <>
      {deck.length > 1 ? (
        <section className="tnd-queue" aria-label="Далі в колоді">
          <h2>Далі в колоді</h2>
          <ol className="tnd-shelf-list">
            {deck.slice(1, 6).map((work) => (
              <li key={work.id} style={{ '--h': hue(work.title) } as CSSProperties}>
                <button
                  type="button"
                  disabled={leaving !== 0}
                  onClick={() => {
                    setPicked(work.id);
                    setReading(false);
                    setBrowsing(false);
                  }}
                >
                  <strong>{work.title}</strong>
                  <small>
                    {work.author.alias}
                    <UserBadge appearance={work.author.appearance} size={14} /> · {work.minutes} хв
                  </small>
                </button>
              </li>
            ))}
          </ol>
        </section>
      ) : null}
    </>
  );

  return (
    <section className="tnd" aria-labelledby="tinder-title">
      <header className="tnd-head">
        <p className="tnd-kicker">Літературний тіндер</p>
        <h1 id="tinder-title">Знайди текст, що зачепить</h1>
        <p className="tnd-lead">
          Гортай уривки: подобається — вправо, далі — вліво. Торкнися картки, щоб прочитати
          повністю.
        </p>
      </header>

      <div className="tnd-layout">
        <div className="tnd-main">
          {top && reading ? (
            <TinderReading
              work={top}
              onClose={() => {
                smooth(() => {
                  setReading(false);
                });
              }}
            />
          ) : (
            <div className="tnd-stage">
              {top ? (
                <>
                  {deck.slice(1, 3).map((work, at) => (
                    <span
                      key={work.id}
                      className="tnd-card tnd-under"
                      style={{ '--depth': at + 1, '--h': hue(work.title) } as CSSProperties}
                      aria-hidden="true"
                    />
                  ))}
                  <article
                    key={top.id}
                    className={`tnd-card tnd-top ${drag.active ? 'is-dragging' : ''} ${leaving ? 'is-leaving' : ''}`}
                    style={cardStyle}
                    aria-label={`${top.title}, ${top.author.alias}`}
                    onPointerDown={onDown}
                    onPointerMove={onMove}
                    onPointerUp={onUp}
                    onPointerCancel={onCancel}
                  >
                    <span className="tnd-stamp tnd-stamp-like" aria-hidden="true">
                      До серця
                    </span>
                    <p className="tnd-meta">
                      <span>{top.category?.label ?? 'Твір'}</span>
                      <span>{top.minutes} хв читання</span>
                    </p>
                    <h2>{top.title}</h2>
                    <p className="tnd-text">
                      {opening.isPending ? (
                        <span role="status" className="sr-only">
                          Відкриваємо текст…
                        </span>
                      ) : (
                        <RichPreview
                          compact
                          text={
                            opening.data?.text ||
                            top.excerpt ||
                            top.summary ||
                            'Відкрий, щоб прочитати повністю.'
                          }
                        />
                      )}
                    </p>
                    <footer className="tnd-card-foot">
                      <span className="tnd-author">
                        <Avatar
                          name={top.author.alias}
                          size="sm"
                          appearance={top.author.appearance}
                        />
                        <span>
                          {top.author.alias}
                          <UserBadge appearance={top.author.appearance} size={14} />
                        </span>
                      </span>
                      {top.tags.length ? (
                        <span className="tnd-tags">
                          {top.tags.slice(0, 3).map((tag) => (
                            <span key={tag}>#{tag}</span>
                          ))}
                        </span>
                      ) : null}
                    </footer>
                  </article>
                </>
              ) : onMore ? (
                <Loader label="Тасуємо колоду…" />
              ) : (
                <div className="tnd-card tnd-done">
                  <BookOpen aria-hidden="true" size={36} />
                  <h2>Колода закінчилась</h2>
                  <p>Нові тексти з’являться, щойно автори їх опублікують.</p>
                  <button type="button" className="tnd-pill" onClick={reset}>
                    <RotateCcw aria-hidden="true" size={15} /> Перетасувати знову
                  </button>
                </div>
              )}
            </div>
          )}

          {top ? (
            <div className="tnd-actions" role="group" aria-label="Дії з текстом">
              <button
                type="button"
                className="tnd-act is-small"
                disabled={!lastId}
                onClick={undo}
                title="Повернути попередній (Z)"
              >
                <Undo2 aria-hidden="true" size={18} />
                <span>Назад</span>
              </button>
              <button
                type="button"
                className="tnd-act is-skip"
                onClick={() => {
                  turn(-1);
                }}
                title="Далі (←)"
              >
                <X aria-hidden="true" size={24} />
                <span>Далі</span>
              </button>
              <button
                type="button"
                className="tnd-act is-read"
                aria-pressed={reading}
                onClick={() => {
                  smooth(() => {
                    setReading(!reading);
                  });
                }}
                title="Читати (↑)"
              >
                <BookOpen aria-hidden="true" size={20} />
                <span>{reading ? 'До колоди' : 'Читати'}</span>
              </button>
              <button
                type="button"
                className={`tnd-act is-like ${liked ? 'is-liked' : ''}`}
                disabled={!canLike}
                onClick={() => {
                  setGiven(top.id);
                  love();
                }}
                title={liked ? 'Уже вподобано' : 'До серця (→)'}
              >
                <LikeHeart liked={liked} burst={given === top.id} size={24} />
                <span>{liked ? 'Вподобано' : 'До серця'}</span>
              </button>
            </div>
          ) : null}

          {like.data?.rewarded ? (
            <p className="tnd-reward" role="status">
              +{like.data.amount} іскор за {like.data.goal} вподобаних творів!
            </p>
          ) : null}

          {reward.data ? (
            <p className="tnd-progress">
              До +{reward.data.amount} іскор: {reward.data.progress} з {reward.data.goal} вподобань
            </p>
          ) : null}

          {like.isError ? (
            <p className="tnd-problem" role="alert">
              Вподобання не збереглося. Відкрий твір і спробуй ще раз.
            </p>
          ) : null}

          <p className="tnd-foot">
            {deck.length
              ? `${onMore ? 'Ще понад' : 'Ще'} ${String(deck.length)} ${plural(deck.length, 'текст', 'тексти', 'текстів')} у колоді`
              : onMore
                ? ''
                : 'Усе переглянуто'}
            <button
              type="button"
              className="tnd-browse"
              aria-haspopup="dialog"
              onClick={() => {
                setBrowsing(true);
              }}
            >
              Черга
            </button>
            <span className="tnd-keys" aria-hidden="true">
              <kbd>←</kbd> <kbd>→</kbd> <kbd>↑</kbd> <kbd>Z</kbd>
            </span>
          </p>
        </div>

        <aside className="tnd-shelf" aria-label="Черга">
          {shelf}
        </aside>
      </div>

      <SystemPanel
        open={browsing}
        onClose={() => {
          setBrowsing(false);
        }}
        title="Черга"
      >
        <div className="tnd-sheet">{shelf}</div>
      </SystemPanel>
    </section>
  );
}

/** The whole text, opened in place of the deck: read it, then decide with the same buttons below. */
function TinderReading({ work, onClose }: { work: Work; onClose: () => void }) {
  const full = useQuery({
    queryKey: ['work', work.slug],
    queryFn: () =>
      unwrap(api.GET('/api/v1/works/{slug}', { params: { path: { slug: work.slug } } })),
  });
  const detail = full.data;
  return (
    <article
      className="tnd-read"
      style={{ '--h': hue(work.title) } as CSSProperties}
      aria-label={`Читання: ${work.title}`}
    >
      <button type="button" className="tnd-read-back" onClick={onClose}>
        <ArrowLeft aria-hidden="true" size={15} /> До колоди
      </button>
      <p className="tnd-meta">
        <span>{work.category?.label ?? 'Твір'}</span>
        <span>{work.minutes} хв читання</span>
      </p>
      <h2>{work.title}</h2>
      <p className="tnd-author">
        <Avatar name={work.author.alias} size="sm" appearance={work.author.appearance} />
        <Link to={`/authors/${work.author.slug}`}>
          {work.author.alias}
          <UserBadge appearance={work.author.appearance} />
        </Link>
      </p>
      {full.isPending ? <Loader label="Відкриваємо текст…" /> : null}
      {detail?.body ? (
        <div className="tnd-read-prose">
          <RichText text={detail.body} compact />
        </div>
      ) : null}
      {detail && !detail.body && detail.chapters.length ? (
        <ol className="tnd-read-chapters">
          {detail.chapters.map((chapter) => (
            <li key={chapter.position}>
              <Link to={`/works/${work.slug}/chapters/${String(chapter.position)}`}>
                {chapter.title}
              </Link>
            </li>
          ))}
        </ol>
      ) : null}
      {full.isError ? (
        <p className="tnd-text">
          <RichPreview text={work.excerpt || work.summary || 'Текст не завантажився.'} />
        </p>
      ) : null}
      <p className="tnd-read-end">
        Вирішуй кнопками нижче або{' '}
        <Link to={`/works/${work.slug}#discussion`}>відкрий твір з обговоренням</Link>.
      </p>
    </article>
  );
}
