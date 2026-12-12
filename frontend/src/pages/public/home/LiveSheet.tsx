import { Pause, Play, SkipForward } from 'lucide-react';
import { type CSSProperties, Fragment, useEffect, useId, useRef, useState } from 'react';

import { SheetRow } from '@/shared/components/Sheet';

import { EXCERPTS, type Excerpt, type Mood, MOODS } from './excerpts';
import { usePrefersReducedMotion, useReveal } from './motion';

export { EXCERPTS, MOODS } from './excerpts';

// Letters as people see them, so that ї or й with a combining mark stays one letter.
const graphemes = new Intl.Segmenter('uk', { granularity: 'grapheme' });

const CHAR_MS = 26;
const LINE_MS = 260;
const HOLD_MS = 6500;
const LEAVE_MS = 700;

function source(excerpt: Excerpt): string {
  return excerpt.year ? `«${excerpt.title}», ${String(excerpt.year)}` : `«${excerpt.title}»`;
}

/** When each letter appears, and when the whole excerpt has been written. */
function schedule(text: string): { lines: { char: string; at: number }[][][]; total: number } {
  let at = 0;
  const lines = text.split('\n').map((line, row) => {
    if (row > 0) at += LINE_MS;
    return line.split(' ').map((word) =>
      Array.from(graphemes.segment(word), ({ segment }) => segment).map((char) => {
        const letter = { char, at };
        at += CHAR_MS;
        return letter;
      }),
    );
  });
  return { lines, total: at };
}

function timing(ms: number): CSSProperties {
  return { '--at': `${String(Math.round(ms))}ms` } as CSSProperties;
}

/**
 * «Живий аркуш»: the reader finishes the sentence «Мені зараз хочеться …», the stage takes on the colour of
 * that mood, and a classic excerpt for it is inked in letter by letter and signed.
 */
export function LiveSheet() {
  const reduced = usePrefersReducedMotion();
  const { ref, shown } = useReveal<HTMLElement>();
  const prompt = useId();
  const [mood, setMood] = useState<Mood | null>(null);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const pool = mood ? EXCERPTS.filter((item) => item.mood === mood) : EXCERPTS;
  const position = index % pool.length;
  const excerpt = pool[position] ?? EXCERPTS[0];
  const { lines, total } = schedule(excerpt?.text ?? '');
  const animated = !reduced && shown;
  const cycle = total + HOLD_MS;

  // The excerpt stays for a while after it is written, then lifts off the page and the next one begins.
  // A pause keeps the time already spent, so the progress line and the change stay in step.
  const remaining = useRef(cycle);
  useEffect(() => {
    remaining.current = cycle;
  }, [cycle, mood, index]);

  useEffect(() => {
    if (!animated || paused) return;
    const started = performance.now();
    const left = remaining.current;
    const leave = window.setTimeout(() => {
      setLeaving(true);
    }, left);
    const next = window.setTimeout(() => {
      setLeaving(false);
      setIndex((value) => value + 1);
    }, left + LEAVE_MS);
    return () => {
      window.clearTimeout(leave);
      window.clearTimeout(next);
      remaining.current = Math.max(0, left - (performance.now() - started));
    };
  }, [animated, paused, cycle, mood, index]);

  const show = (nextIndex: number, nextMood: Mood | null = mood) => {
    setMood(nextMood);
    setIndex(nextIndex);
    setLeaving(false);
    setPaused(false);
  };

  const choices: { id: Mood | null; label: string }[] = [
    ...MOODS,
    { id: null, label: 'будь-чого' },
  ];

  return (
    <section
      ref={ref}
      id="live-sheet"
      aria-labelledby="live-sheet-title"
      data-mood={mood ?? 'all'}
      className={`home-live reveal ${shown ? 'is-shown' : ''} ${animated ? 'is-animated' : ''}`}
    >
      <SheetRow
        note={
          <span className="home-live-count" key={`${mood ?? 'all'}-${String(position)}`}>
            <span className="home-note-number">
              {String(position + 1).padStart(2, '0')}
              <span className="text-quiet"> / {String(pool.length).padStart(2, '0')}</span>
            </span>
            <span className="block">
              {mood ? MOODS.find((item) => item.id === mood)?.label : 'усе підряд'}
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

        <div className="home-moods mt-4">
          <span id={prompt} className="home-moods-lead">
            Мені зараз хочеться
          </span>{' '}
          <span role="group" aria-labelledby={prompt}>
            {choices.map((choice, at) => (
              <Fragment key={choice.id ?? 'all'}>
                <span className="whitespace-nowrap">
                  <button
                    type="button"
                    className="home-mood"
                    aria-pressed={mood === choice.id}
                    onClick={() => {
                      show(0, mood === choice.id ? null : choice.id);
                    }}
                  >
                    <span className="home-pen">
                      {choice.label}
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 200 14"
                        preserveAspectRatio="none"
                        className="home-pen-line"
                      >
                        <path d="M2 9 C 40 3, 80 12, 120 6 S 180 4, 198 8" pathLength="1" />
                      </svg>
                    </span>
                  </button>
                  {at < choices.length - 1 ? (
                    <span aria-hidden="true" className="home-mood-dot">
                      ·
                    </span>
                  ) : null}
                </span>{' '}
              </Fragment>
            ))}
          </span>
        </div>

        <div className="home-stage mt-6">
          <span aria-hidden="true" className="home-stage-quote">
            «
          </span>
          <figure
            key={`${mood ?? 'all'}-${String(position)}`}
            className={`home-stage-inner ${leaving ? 'is-leaving' : ''} ${paused ? 'is-paused' : ''}`}
            style={{ '--cycle': `${String(cycle)}ms` } as CSSProperties}
          >
            <blockquote className="home-stage-text font-reading">
              <span aria-hidden="true">
                {lines.map((words, row) => (
                  <span key={row} className="home-verse">
                    {words.map((letters, column) => (
                      <Fragment key={column}>
                        {column > 0 ? ' ' : null}
                        <span className="home-word-ink">
                          {letters.map((letter, at) => (
                            <span key={at} className="home-letter" style={timing(letter.at)}>
                              {letter.char}
                            </span>
                          ))}
                        </span>
                      </Fragment>
                    ))}
                  </span>
                ))}
              </span>
              <span className="sr-only">{excerpt?.text}</span>
            </blockquote>
            <figcaption className="home-sign" style={timing(total + 200)}>
              <span className="home-pen">
                — {excerpt?.author}
                <svg
                  aria-hidden="true"
                  viewBox="0 0 200 14"
                  preserveAspectRatio="none"
                  className="home-pen-line"
                >
                  <path d="M2 9 C 40 3, 80 12, 120 6 S 180 4, 198 8" pathLength="1" />
                </svg>
              </span>
              <span className="home-sign-source">{excerpt ? source(excerpt) : null}</span>
            </figcaption>
          </figure>
          {animated ? (
            <span
              key={`progress-${mood ?? 'all'}-${String(position)}`}
              aria-hidden="true"
              className={`home-progress ${paused ? 'is-paused' : ''}`}
              style={{ '--cycle': `${String(cycle)}ms` } as CSSProperties}
            />
          ) : null}
        </div>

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
          <button
            type="button"
            className="home-chip"
            onClick={() => {
              show(index + 1);
            }}
          >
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
