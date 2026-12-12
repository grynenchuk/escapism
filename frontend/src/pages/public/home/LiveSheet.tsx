import { Pause, Play, Shuffle, SkipForward } from 'lucide-react';
import { useEffect, useState } from 'react';

import { SheetRow } from '@/shared/components/Sheet';

import { usePrefersReducedMotion, useReveal } from './motion';

export type Mood = 'strength' | 'love' | 'cosy' | 'sad' | 'escape' | 'thoughtful';

interface Excerpt {
  author: string;
  title: string;
  year?: number;
  mood: Mood;
  text: string;
}

export const MOODS: readonly { id: Mood; label: string }[] = [
  { id: 'strength', label: 'Додай сили' },
  { id: 'love', label: 'Закохано' },
  { id: 'cosy', label: 'Затишно' },
  { id: 'sad', label: 'Сумно' },
  { id: 'escape', label: 'Хочу втекти' },
  { id: 'thoughtful', label: 'Задумливо' },
];

// Public-domain classics, shown until the platform has works of its own to put here.
export const EXCERPTS: readonly Excerpt[] = [
  {
    author: 'Леся Українка',
    title: 'Contra spem spero!',
    year: 1890,
    mood: 'strength',
    text: 'Гетьте, думи, ви хмари осінні!\nТож тепера весна золота!\nЧи то так у жалю, в голосінні\nПроминуть молодії літа?',
  },
  {
    author: 'Тарас Шевченко',
    title: 'І мертвим, і живим…',
    year: 1845,
    mood: 'thoughtful',
    text: 'Учітесь, брати мої,\nДумайте, читайте,\nІ чужому научайтесь,\nЙ свого не цурайтесь.',
  },
  {
    author: 'Іван Франко',
    title: 'Ой ти, дівчино, з горіха зерня…',
    mood: 'love',
    text: 'Ой ти, дівчино, з горіха зерня,\nЧом твоє серденько — колюче терня?\nЧом твої устоньки — тиха молитва,\nА твоє слово остре, як бритва?',
  },
  {
    author: 'Тарас Шевченко',
    title: 'Садок вишневий коло хати…',
    year: 1847,
    mood: 'cosy',
    text: 'Садок вишневий коло хати,\nХрущі над вишнями гудуть,\nПлугатарі з плугами йдуть,\nСпівають ідучи дівчата,\nА матері вечерять ждуть.',
  },
  {
    author: 'Леся Українка',
    title: 'Хотіла б я піснею стати…',
    mood: 'escape',
    text: 'Хотіла б я піснею стати\nУ сю хвилину ясну,\nЩоб вільно по світу літати,\nЩоб вітер розносив луну.',
  },
  {
    author: 'Іван Франко',
    title: 'Чого являєшся мені…',
    mood: 'sad',
    text: 'Чого являєшся мені\nУ сні?\nЧого звертаєш ти до мене\nЧудові очі ті ясні,\nСумні?',
  },
  {
    author: 'Іван Франко',
    title: 'Гімн',
    year: 1880,
    mood: 'strength',
    text: 'Вічний революціонер —\nДух, що тіло рве до бою,\nРве за поступ, щастя й волю, —\nВін живе, він ще не вмер.',
  },
  {
    author: 'Тарас Шевченко',
    title: 'Заповіт',
    year: 1845,
    mood: 'thoughtful',
    text: 'Як умру, то поховайте\nМене на могилі,\nСеред степу широкого,\nНа Вкраїні милій.',
  },
  {
    author: 'Леся Українка',
    title: 'Слово, чому ти не твердая криця…',
    year: 1896,
    mood: 'strength',
    text: 'Слово, чому ти не твердая криця,\nЩо серед бою так ясно іскриться?\nЧом ти не гострий, безжалісний меч,\nТой, що здійма вражі голови з плеч?',
  },
];

type Phase = 'typing' | 'erasing';

const TYPE_MS = 42;
const LINE_PAUSE_MS = 380;
const HOLD_MS = 5200;
const ERASE_MS = 9;

/** One block per line, so a line too long for a phone wraps under itself with a hanging indent. */
function Verses({ text, caret = false }: { text: string; caret?: boolean }) {
  const lines = text.split('\n');
  return lines.map((line, at) => (
    <span key={at} className="home-verse">
      {line}
      {caret && at === lines.length - 1 ? <span className="home-caret" /> : null}
    </span>
  ));
}

function source(excerpt: Excerpt): string {
  return excerpt.year ? `«${excerpt.title}», ${String(excerpt.year)}` : `«${excerpt.title}»`;
}

/**
 * «Живий аркуш»: a real excerpt written out letter by letter, as if someone were writing it right now. The
 * reader can say how they feel, and the sheet answers with a text for that mood.
 */
export function LiveSheet() {
  const reduced = usePrefersReducedMotion();
  const { ref, shown } = useReveal<HTMLElement>();
  const [mood, setMood] = useState<Mood | null>(null);
  const [index, setIndex] = useState(0);
  const [count, setCount] = useState(0);
  const [phase, setPhase] = useState<Phase>('typing');
  const [paused, setPaused] = useState(false);

  const pool = mood ? EXCERPTS.filter((item) => item.mood === mood) : EXCERPTS;
  const excerpt = pool[index % pool.length] ?? EXCERPTS[0];
  const text = excerpt?.text ?? '';
  // Without motion the whole excerpt is there at once, and only the buttons change it.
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
    } else if (count <= 0) {
      delay = 260;
      step = () => {
        setIndex((value) => value + 1);
        setPhase('typing');
      };
    } else {
      delay = ERASE_MS;
      step = () => {
        setCount((value) => Math.max(0, value - 3));
      };
    }
    const timer = window.setTimeout(step, delay);
    return () => {
      window.clearTimeout(timer);
    };
  }, [animated, paused, phase, count, text]);

  const restart = (nextIndex: number) => {
    setIndex(nextIndex);
    setCount(0);
    setPhase('typing');
    setPaused(false);
  };

  const choose = (chosen: Mood | null) => {
    setMood(chosen);
    restart(0);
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
          <span className="home-live-note" key={`${mood ?? 'all'}-${String(index)}`}>
            <span className="block font-medium text-ink">{excerpt?.author}</span>
            <span className="block">{excerpt ? source(excerpt) : null}</span>
          </span>
        }
      >
        <h2
          id="live-sheet-title"
          className="text-sm font-medium tracking-[0.18em] text-margin uppercase"
        >
          Живий аркуш
        </h2>
        <p className="mt-3 font-display text-[1.6rem] leading-tight font-medium sm:text-[2rem]">
          Який у тебе настрій? Аркуш підбере текст.
        </p>

        <div role="group" aria-label="Настрій" className="home-moods mt-5">
          {MOODS.map((item) => (
            <button
              key={item.id}
              type="button"
              className="home-mood"
              aria-pressed={mood === item.id}
              onClick={() => {
                choose(mood === item.id ? null : item.id);
              }}
            >
              {item.label}
            </button>
          ))}
          <button
            type="button"
            className="home-mood"
            aria-pressed={mood === null}
            onClick={() => {
              choose(null);
            }}
          >
            <Shuffle aria-hidden="true" className="size-4" />
            Будь-що
          </button>
        </div>

        <figure className="home-live-paper mt-5" data-mood={mood ?? 'all'}>
          {/* The full text is laid out invisibly underneath, so the page does not jump while it is written. */}
          <blockquote className="home-live-text font-reading">
            <span aria-hidden="true" className="invisible col-start-1 row-start-1">
              <Verses text={text} />
            </span>
            <span aria-hidden="true" className="col-start-1 row-start-1">
              <Verses text={visible} caret={animated} />
            </span>
            <span className="sr-only">{text}</span>
          </blockquote>
          <figcaption className="sr-only">
            {excerpt?.author}, {excerpt ? source(excerpt) : null}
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
          <button
            type="button"
            className="home-chip"
            onClick={() => {
              restart(index + 1);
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
