import './tinder.css';

import { ArrowUpRight, Heart, RotateCcw, Sparkles, X } from 'lucide-react';
import { type CSSProperties, type PointerEvent, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import { Avatar, hue } from '@/features/shell/AppShell';
import type { components } from '@/shared/api/schema';

type Work = components['schemas']['WorkCard'];
type Verdict = 'like' | 'skip';

/*
 * Literary Tinder, as on the old site: one text at a time and three choices — like, skip, open. Here the
 * texts lie in a deck you can swipe; choices stay on this device until the API records them. Every 20
 * likes is a small celebration, as the old 20-text goal was.
 */

const KEY = 'escapism.tinder';
const GOAL = 20;
const THRESHOLD = 110;

interface Saved {
  seen: Record<string, Verdict>;
  likes: number;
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

export function LiteraryTinder({ works }: { works: Work[] }) {
  const [saved, setSaved] = useState(load);
  const [drag, setDrag] = useState({ x: 0, y: 0, active: false });
  const [leaving, setLeaving] = useState<Verdict | null>(null);
  const [party, setParty] = useState(false);
  const start = useRef({ x: 0, y: 0 });

  const deck = works.filter((work) => !(work.id in saved.seen));
  const top = deck[0];
  const progress = saved.likes % GOAL;
  const matches = works.filter((work) => saved.seen[work.id] === 'like');

  const decide = (verdict: Verdict) => {
    if (!top || leaving) return;
    setLeaving(verdict);
    window.setTimeout(() => {
      const likes = saved.likes + (verdict === 'like' ? 1 : 0);
      const next = { seen: { ...saved.seen, [top.id]: verdict }, likes };
      setSaved(next);
      localStorage.setItem(KEY, JSON.stringify(next));
      if (verdict === 'like' && likes % GOAL === 0) setParty(true);
      setLeaving(null);
      setDrag({ x: 0, y: 0, active: false });
    }, 320);
  };

  useEffect(() => {
    if (!party) return;
    const id = window.setTimeout(() => {
      setParty(false);
    }, 2600);
    return () => {
      window.clearTimeout(id);
    };
  }, [party]);

  const onDown = (event: PointerEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).closest('a,button')) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    start.current = { x: event.clientX, y: event.clientY };
    setDrag({ x: 0, y: 0, active: true });
  };
  const onMove = (event: PointerEvent<HTMLElement>) => {
    if (!drag.active) return;
    setDrag({
      x: event.clientX - start.current.x,
      y: (event.clientY - start.current.y) * 0.3,
      active: true,
    });
  };
  const onUp = () => {
    if (!drag.active) return;
    if (drag.x > THRESHOLD) decide('like');
    else if (drag.x < -THRESHOLD) decide('skip');
    else setDrag({ x: 0, y: 0, active: false });
  };

  const lean = Math.max(-1, Math.min(1, drag.x / THRESHOLD));
  const flying = leaving === 'like' ? 1 : leaving === 'skip' ? -1 : 0;
  const cardStyle = {
    '--x': `${String(flying ? flying * 140 : drag.x)}${flying ? 'vw' : 'px'}`,
    '--y': `${String(drag.y)}px`,
    '--r': `${String(flying ? flying * 30 : lean * 12)}deg`,
    '--like': String(Math.max(0, flying > 0 ? 1 : lean)),
    '--skip': String(Math.max(0, flying < 0 ? 1 : -lean)),
  } as CSSProperties;

  return (
    <section className="tnd" aria-labelledby="tinder-title">
      <header className="tnd-head">
        <div>
          <p className="tnd-kicker">
            <Sparkles aria-hidden="true" size={14} /> Літературний тіндер
          </p>
          <h2 id="tinder-title">Знайди текст, що зачепить</h2>
          <p className="tnd-lead">
            Тягни вправо — подобається, вліво — далі. Або тисни кнопки під карткою.
          </p>
        </div>
        <Ring value={progress} goal={GOAL} />
      </header>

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
              style={{ ...cardStyle, '--h': hue(top.title) } as CSSProperties}
              aria-label={`${top.title}, ${top.author.alias}`}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
            >
              <span className="tnd-stamp tnd-stamp-like" aria-hidden="true">
                Моє!
              </span>
              <span className="tnd-stamp tnd-stamp-skip" aria-hidden="true">
                Далі
              </span>
              <p className="tnd-author">
                <Avatar name={top.author.alias} size="sm" />
                <span>
                  <strong>{top.author.alias}</strong>
                  <small>
                    {top.category?.label ?? 'Твір'} · {top.minutes} хв
                  </small>
                </span>
              </p>
              <h3>{top.title}</h3>
              <p className="tnd-text">
                {top.excerpt || top.summary || 'Відкрий, щоб прочитати повністю.'}
              </p>
              {top.tags.length ? (
                <p className="tnd-tags">
                  {top.tags.slice(0, 3).map((tag) => (
                    <span key={tag}>#{tag}</span>
                  ))}
                </p>
              ) : null}
            </article>
          </>
        ) : (
          <div className="tnd-card tnd-done">
            <Heart aria-hidden="true" size={40} />
            <h3>Ти переглянув усі тексти</h3>
            <p>Нові з’являться, щойно автори опублікують. А поки — твої вподобані:</p>
            <ul>
              {matches.slice(0, 5).map((work) => (
                <li key={work.id}>
                  <Link to={`/works/${work.slug}`}>
                    {work.title} <small>· {work.author.alias}</small>
                  </Link>
                </li>
              ))}
            </ul>
            <button
              type="button"
              className="feed-ghost"
              onClick={() => {
                const next = { seen: {}, likes: saved.likes };
                setSaved(next);
                localStorage.setItem(KEY, JSON.stringify(next));
              }}
            >
              <RotateCcw aria-hidden="true" size={15} /> Переглянути знову
            </button>
          </div>
        )}
        {party ? <Confetti /> : null}
      </div>

      {top ? (
        <div className="tnd-actions">
          <button
            type="button"
            className="tnd-skip"
            aria-label="Пропустити"
            onClick={() => {
              decide('skip');
            }}
          >
            <X aria-hidden="true" size={26} />
          </button>
          <Link to={`/works/${top.slug}`} className="tnd-open" aria-label="Відкрити твір">
            <ArrowUpRight aria-hidden="true" size={22} />
          </Link>
          <button
            type="button"
            className="tnd-like"
            aria-label="Подобається"
            onClick={() => {
              decide('like');
            }}
          >
            <Heart aria-hidden="true" size={26} fill="currentColor" />
          </button>
        </div>
      ) : null}
      <p className="tnd-foot">
        Залишилось {deck.length} · вподобано {matches.length}
        {party ? (
          <strong className="tnd-cheer"> · {GOAL} вподобань! Ти справжній книголюб 🎉</strong>
        ) : null}
      </p>
    </section>
  );
}

function Ring({ value, goal }: { value: number; goal: number }) {
  const length = 2 * Math.PI * 22;
  return (
    <span className="tnd-ring" aria-label={`Вподобано ${String(value)} із ${String(goal)}`}>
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

function Confetti() {
  return (
    <span className="tnd-confetti" aria-hidden="true">
      {Array.from({ length: 18 }, (_, at) => (
        <span key={at} style={{ '--i': at } as CSSProperties}>
          {['❤', '✦', '❦', '★'][at % 4]}
        </span>
      ))}
    </span>
  );
}
