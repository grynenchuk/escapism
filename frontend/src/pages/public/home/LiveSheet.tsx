import { Pause, Play, SkipForward } from 'lucide-react';
import { useEffect, useState } from 'react';

import { SheetRow } from '@/shared/components/Sheet';

import { usePrefersReducedMotion, useReveal } from './motion';

interface Excerpt {
  author: string;
  title: string;
  year: number;
  text: string;
}

// Public-domain classics, shown until the platform has works of its own to put here.
export const EXCERPTS: readonly Excerpt[] = [
  {
    author: 'Леся Українка',
    title: 'Contra spem spero!',
    year: 1890,
    text: 'Гетьте, думи, ви хмари осінні!\nТож тепера весна золота!\nЧи то так у жалю, в голосінні\nПроминуть молодії літа?',
  },
  {
    author: 'Тарас Шевченко',
    title: 'І мертвим, і живим…',
    year: 1845,
    text: 'Учітесь, брати мої,\nДумайте, читайте,\nІ чужому научайтесь,\nЙ свого не цурайтесь.',
  },
  {
    author: 'Іван Франко',
    title: 'Гімн',
    year: 1880,
    text: 'Вічний революціонер —\nДух, що тіло рве до бою,\nРве за поступ, щастя й волю, —\nВін живе, він ще не вмер.',
  },
  {
    author: 'Леся Українка',
    title: 'Слово, чому ти не твердая криця…',
    year: 1896,
    text: 'Слово, чому ти не твердая криця,\nЩо серед бою так ясно іскриться?\nЧом ти не гострий, безжалісний меч,\nТой, що здійма вражі голови з плеч?',
  },
];

type Phase = 'typing' | 'holding' | 'erasing';

const TYPE_MS = 42;
const LINE_PAUSE_MS = 380;
const HOLD_MS = 5200;
const ERASE_MS = 9;

/** «Живий аркуш»: a real excerpt written out letter by letter, as if someone were writing it right now. */
export function LiveSheet() {
  const reduced = usePrefersReducedMotion();
  const { ref, shown } = useReveal<HTMLElement>();
  const [index, setIndex] = useState(0);
  const [count, setCount] = useState(0);
  const [phase, setPhase] = useState<Phase>('typing');
  const [paused, setPaused] = useState(false);

  const excerpt = EXCERPTS[index % EXCERPTS.length] ?? EXCERPTS[0];
  const text = excerpt?.text ?? '';
  // Without motion the whole excerpt is there at once, and only the button changes it.
  const animated = !reduced && shown;
  const visible = animated ? text.slice(0, count) : text;

  useEffect(() => {
    if (!animated || paused) return;
    let delay: number;
    let step: () => void;
    if (phase === 'typing') {
      if (count >= text.length) {
        delay = HOLD_MS;
        step = () => {
          setPhase('erasing');
        };
      } else {
        delay = text[count - 1] === '\n' ? LINE_PAUSE_MS : TYPE_MS + Math.random() * 40;
        step = () => {
          setCount((value) => value + 1);
        };
      }
    } else if (phase === 'erasing') {
      if (count <= 0) {
        delay = 260;
        step = () => {
          setIndex((value) => (value + 1) % EXCERPTS.length);
          setPhase('typing');
        };
      } else {
        delay = ERASE_MS;
        step = () => {
          setCount((value) => Math.max(0, value - 3));
        };
      }
    } else {
      return;
    }
    const timer = window.setTimeout(step, delay);
    return () => {
      window.clearTimeout(timer);
    };
  }, [animated, paused, phase, count, text]);

  const next = () => {
    setIndex((value) => (value + 1) % EXCERPTS.length);
    setCount(0);
    setPhase('typing');
  };

  return (
    <section
      ref={ref}
      id="live-sheet"
      aria-labelledby="live-sheet-title"
      className={`home-live reveal ${shown ? 'is-shown' : ''}`}
    >
      <SheetRow
        note={
          <span className="home-live-note" key={index}>
            <span className="block font-medium text-ink">{excerpt?.author}</span>
            <span className="block">
              «{excerpt?.title}», {excerpt?.year}
            </span>
          </span>
        }
      >
        <h2
          id="live-sheet-title"
          className="text-sm font-medium tracking-[0.18em] text-margin uppercase"
        >
          Живий аркуш
        </h2>

        <figure className="home-live-paper mt-5">
          {/* The full text is laid out invisibly underneath, so the page does not jump while it is written. */}
          <blockquote className="home-live-text font-reading">
            <span aria-hidden="true" className="invisible col-start-1 row-start-1">
              {text}
            </span>
            <span aria-hidden="true" className="col-start-1 row-start-1">
              {visible}
              {animated ? <span className="home-caret" /> : null}
            </span>
            <span className="sr-only">{text}</span>
          </blockquote>
          <figcaption className="sr-only">
            {excerpt?.author}, «{excerpt?.title}», {excerpt?.year}
          </figcaption>
        </figure>

        <div className="mt-6 flex flex-wrap items-center gap-x-2 gap-y-3">
          {reduced ? null : (
            <button
              type="button"
              className="home-chip"
              aria-pressed={paused}
              onClick={() => {
                setPaused((value) => !value);
              }}
            >
              {paused ? (
                <Play aria-hidden="true" className="size-4" />
              ) : (
                <Pause aria-hidden="true" className="size-4" />
              )}
              {paused ? 'Продовжити' : 'Пауза'}
            </button>
          )}
          <button type="button" className="home-chip" onClick={next}>
            <SkipForward aria-hidden="true" className="size-4" />
            Наступний уривок
          </button>
          <p className="text-sm text-quiet">
            Поки тут класика. Згодом — уривки з творів наших авторів.
          </p>
        </div>
      </SheetRow>
    </section>
  );
}
