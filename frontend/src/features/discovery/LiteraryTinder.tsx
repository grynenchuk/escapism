import './tinder.css';

import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, BookOpen, Heart, RotateCcw, Undo2, X } from 'lucide-react';
import { type CSSProperties, type PointerEvent, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import { UserBadge } from '@/features/economy/Cosmetics';
import { Avatar, hue } from '@/features/shell/AppShell';
import { SystemPanel } from '@/features/shell/SystemPanel';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { Loader } from '@/shared/components/Loader';
import { smooth } from '@/shared/lib/smooth';
import { plain } from '@/shared/lib/rich';
import { RichText } from '@/shared/components/RichText';

type Work = components['schemas']['WorkCard'];
type Verdict = 'like' | 'skip';

/*
 * Literary Tinder: one text at a time, three choices — like, skip, read. Swipe the card, use the buttons,
 * or the keys (← → ↑, Z to undo). Choices stay on this device; there is no API for them yet.
 * On wide screens the liked texts gather on a shelf beside the deck, so nothing found is lost.
 */

const KEY = 'escapism.tinder';
const GOAL = 20;
const THRESHOLD = 100;

interface Saved {
  seen: Record<string, Verdict>;
  likes: number;
  /** Order of decisions, newest last: what "Повернути" takes back. */
  order?: string[];
}

function load(): Saved {
  try {
    return {
      seen: {},
      likes: 0,
      ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Saved>),
    };
  } catch {
    return { seen: {}, likes: 0 };
  }
}

function plural(n: number, one: string, few: string, many: string) {
  const a = n % 10;
  const b = n % 100;
  if (a === 1 && b !== 11) return one;
  if (a >= 2 && a <= 4 && (b < 12 || b > 14)) return few;
  return many;
}

export function LiteraryTinder({ works }: { works: Work[] }) {
  const [saved, setSaved] = useState(load);
  const [drag, setDrag] = useState({ x: 0, y: 0, active: false });
  const [leaving, setLeaving] = useState<Verdict | null>(null);
  const [reading, setReading] = useState(false);
  // A text chosen from the queue (or brought back) goes to the top of the deck.
  const [picked, setPicked] = useState<string | null>(null);
  // Phones have no room beside the deck: the queue and the shelf open in a panel.
  const [browsing, setBrowsing] = useState(false);
  const start = useRef({ x: 0, y: 0 });
  const pointer = useRef({ x: 0, y: 0 });
  const moveFrame = useRef<number | null>(null);

  const unseen = works.filter((work) => !(work.id in saved.seen));
  const deck = [
    ...unseen.filter((work) => work.id === picked),
    ...unseen.filter((work) => work.id !== picked),
  ];
  const top = deck[0];
  const matches = works.filter((work) => saved.seen[work.id] === 'like');
  const order = saved.order ?? [];
  const lastId = order.at(-1);
  const progress = saved.likes % GOAL;

  const store = (next: Saved) => {
    setSaved(next);
    localStorage.setItem(KEY, JSON.stringify(next));
  };

  const decide = (verdict: Verdict) => {
    if (!top || leaving) return;
    setReading(false);
    setLeaving(verdict);
    window.setTimeout(() => {
      const next: Saved = {
        seen: { ...saved.seen, [top.id]: verdict },
        likes: saved.likes + (verdict === 'like' ? 1 : 0),
        order: [...(saved.order ?? []), top.id].slice(-50),
      };
      setSaved(next);
      localStorage.setItem(KEY, JSON.stringify(next));
      setLeaving(null);
      setDrag({ x: 0, y: 0, active: false });
    }, 220);
  };

  const undo = () => {
    if (!lastId || leaving) return;
    const verdict = saved.seen[lastId];
    const seen = Object.fromEntries(Object.entries(saved.seen).filter(([id]) => id !== lastId));
    const next: Saved = {
      seen,
      likes: Math.max(0, saved.likes - (verdict === 'like' ? 1 : 0)),
      order: order.slice(0, -1),
    };
    setSaved(next);
    localStorage.setItem(KEY, JSON.stringify(next));
    setPicked(lastId);
    setReading(false);
  };

  // Keys for those at a keyboard; ignored while typing. Rebound each render to see the current card.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (target.closest('input, textarea, [contenteditable="true"]')) return;
      if (event.metaKey || event.ctrlKey || event.altKey || browsing) return;
      if (event.key === 'ArrowRight') decide('like');
      else if (event.key === 'ArrowLeft') decide('skip');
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
    if (x > THRESHOLD) decide('like');
    else if (x < -THRESHOLD) decide('skip');
    else {
      // A tap without a swipe opens the text.
      if (Math.abs(x) < 6 && Math.abs(y) < 6)
        smooth(() => {
          setReading(true);
        });
      setDrag({ x: 0, y: 0, active: false });
    }
  };

  const lean = Math.max(-1, Math.min(1, drag.x / THRESHOLD));
  const flying = leaving === 'like' ? 1 : leaving === 'skip' ? -1 : 0;
  const cardStyle = {
    '--x': flying ? `${String(flying * 120)}%` : `${String(drag.x)}px`,
    '--y': `${String(drag.y)}px`,
    '--r': `${String(flying ? flying * 6 : lean * 4)}deg`,
    '--like': String(Math.max(0, flying > 0 ? 1 : lean)),
    '--skip': String(Math.max(0, flying < 0 ? 1 : -lean)),
    '--h': top ? hue(top.title) : 30,
  } as CSSProperties;

  const reset = () => {
    store({ seen: {}, likes: saved.likes, order: [] });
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
                  disabled={leaving !== null}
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
      <div className="tnd-shelf-head">
        <h2>Твоя полиця</h2>
        <Ring value={progress} goal={GOAL} />
      </div>
      {matches.length ? (
        <ol className="tnd-shelf-list">
          {matches
            .slice()
            .reverse()
            .map((work) => (
              <li key={work.id} style={{ '--h': hue(work.title) } as CSSProperties}>
                <Link to={`/works/${work.slug}`}>
                  <strong>{work.title}</strong>
                  <small>
                    {work.author.alias}
                    <UserBadge appearance={work.author.appearance} size={14} /> · {work.minutes} хв
                  </small>
                </Link>
              </li>
            ))}
        </ol>
      ) : (
        <p className="tnd-shelf-empty">Тут збиратимуться тексти, які ти відправиш «до серця».</p>
      )}
    </>
  );

  return (
    <section className="tnd" aria-labelledby="tinder-title">
      <header className="tnd-head">
        <p className="tnd-kicker">Літературний тіндер</p>
        <h1 id="tinder-title">Знайди текст, що зачепить</h1>
        <p className="tnd-lead">
          Гортай уривки: подобається — вправо, не зараз — вліво. Торкнися картки, щоб прочитати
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
                    onPointerCancel={onUp}
                  >
                    <span className="tnd-stamp tnd-stamp-like" aria-hidden="true">
                      До серця
                    </span>
                    <span className="tnd-stamp tnd-stamp-skip" aria-hidden="true">
                      Не зараз
                    </span>
                    <p className="tnd-meta">
                      <span>{top.category?.label ?? 'Твір'}</span>
                      <span>{top.minutes} хв читання</span>
                    </p>
                    <h2>{top.title}</h2>
                    <p className="tnd-text">
                      {plain(top.excerpt || top.summary || 'Відкрий, щоб прочитати повністю.')}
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
              ) : (
                <div className="tnd-card tnd-done">
                  <Heart aria-hidden="true" size={36} />
                  <h2>Колода закінчилась</h2>
                  <p>
                    Нові тексти з’являться, щойно автори їх опублікують.
                    {matches.length ? ' Твої знахідки — на полиці.' : ''}
                  </p>
                  <button type="button" className="tnd-pill" onClick={reset}>
                    <RotateCcw aria-hidden="true" size={15} /> Перетасувати знову
                  </button>
                </div>
              )}
            </div>
          )}

          {top ? (
            <div className="tnd-actions" role="group" aria-label="Рішення щодо тексту">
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
                  decide('skip');
                }}
                title="Не зараз (←)"
              >
                <X aria-hidden="true" size={24} />
                <span>Не зараз</span>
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
                className="tnd-act is-like"
                onClick={() => {
                  decide('like');
                }}
                title="До серця (→)"
              >
                <Heart aria-hidden="true" size={24} fill="currentColor" />
                <span>До серця</span>
              </button>
            </div>
          ) : null}

          <p className="tnd-foot">
            {deck.length
              ? `Ще ${String(deck.length)} ${plural(deck.length, 'текст', 'тексти', 'текстів')} у колоді`
              : 'Усе переглянуто'}
            <button
              type="button"
              className="tnd-browse"
              aria-haspopup="dialog"
              onClick={() => {
                setBrowsing(true);
              }}
            >
              Черга і полиця{matches.length ? ` · ${String(matches.length)}` : ''}
            </button>
            <span className="tnd-keys" aria-hidden="true">
              <kbd>←</kbd> <kbd>→</kbd> <kbd>↑</kbd> <kbd>Z</kbd>
            </span>
          </p>
        </div>

        <aside className="tnd-shelf" aria-label="Черга і полиця">
          {shelf}
        </aside>
      </div>

      <SystemPanel
        open={browsing}
        onClose={() => {
          setBrowsing(false);
        }}
        title="Черга і полиця"
      >
        <div className="tnd-sheet">{shelf}</div>
      </SystemPanel>
    </section>
  );
}

function Ring({ value, goal }: { value: number; goal: number }) {
  const length = 2 * Math.PI * 22;
  return (
    <span
      className="tnd-ring"
      role="img"
      aria-label={`До мети: ${String(value)} із ${String(goal)} вподобань`}
      title={`Мета: ${String(goal)} вподобаних текстів`}
    >
      <svg viewBox="0 0 52 52" aria-hidden="true">
        <circle cx="26" cy="26" r="22" />
        <circle
          cx="26"
          cy="26"
          r="22"
          strokeDasharray={length}
          strokeDashoffset={length * (1 - value / goal)}
        />
      </svg>
      <strong>{value}</strong>
      <small>/{goal}</small>
    </span>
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
          <RichText text={detail.body} />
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
          {plain(work.excerpt || work.summary || 'Текст не завантажився.')}
        </p>
      ) : null}
      <p className="tnd-read-end">
        Вирішуй кнопками нижче або{' '}
        <Link to={`/works/${work.slug}#discussion`}>відкрий твір з обговоренням</Link>.
      </p>
    </article>
  );
}
