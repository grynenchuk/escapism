import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Bookmark, RefreshCw } from 'lucide-react';
import { type CSSProperties, useState } from 'react';
import { Link } from 'react-router';

import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { Loader } from '@/shared/components/Loader';

/*
 * The hook for visitors: pick a mood, get a passage that fits it, and save it to a shelf. The shelf
 * lives on this device; keeping it for good is what registering offers.
 */

type Work = components['schemas']['WorkCard'];
type Passage = {
  id: string;
  slug: string;
  text: string;
  title: string;
  author: string;
  minutes: number;
};

/** Each mood is a set of tags and rubrics; works from the catalogue are matched against them. */
const MOODS: { id: string; label: string; tags: string[]; categories: string[] }[] = [
  {
    id: 'cosy',
    label: 'Затишно',
    tags: ['родина', 'спогади', 'читання', 'блог'],
    categories: ['literary-blog'],
  },
  { id: 'restless', label: 'Тривожно', tags: ['містика', 'горор'], categories: [] },
  { id: 'love', label: 'Закохано', tags: ['кохання', 'море', 'лірика'], categories: ['poetry'] },
  { id: 'sad', label: 'Сумно', tags: ['втрата', 'тиша', 'мініатюра'], categories: [] },
  {
    id: 'brave',
    label: 'Сміливо',
    tags: ['фентезі', 'пригоди', 'театр', 'сміливість'],
    categories: ['drama', 'fanfiction'],
  },
];

function toPassage(work: Work): Passage {
  return {
    id: work.id,
    slug: work.slug,
    text: work.excerpt || work.summary,
    title: work.title,
    author: work.author.alias,
    minutes: work.minutes,
  };
}

/** Works that fit the mood best come first; with no match at all, any work will do. */
function forMood(works: Work[], mood: (typeof MOODS)[number]): Passage[] {
  const scored = works
    .map((work) => ({
      work,
      score:
        work.tags.filter((tag) => mood.tags.includes(tag)).length * 2 +
        Number(Boolean(work.category && mood.categories.includes(work.category.id))),
    }))
    .filter(({ score }) => score > 0)
    .sort((x, y) => y.score - x.score);
  return (scored.length ? scored.map(({ work }) => work) : works).map(toPassage);
}

const SHELF_KEY = 'escapism.guest-shelf';

function readShelf(): Passage[] {
  try {
    const raw = localStorage.getItem(SHELF_KEY);
    return raw ? (JSON.parse(raw) as Passage[]) : [];
  } catch {
    return [];
  }
}

export function MoodPicker() {
  const [mood, setMood] = useState<string | null>(null);
  const [turn, setTurn] = useState(0);
  const [shelf, setShelf] = useState<Passage[]>(readShelf);

  const catalogue = useQuery({
    queryKey: ['catalogue', 'moods'],
    queryFn: () => unwrap(api.GET('/api/v1/works', { params: { query: { limit: 100 } } })),
  });
  const works = catalogue.data?.items ?? [];
  const chosen = MOODS.find((item) => item.id === mood);
  const passages = chosen ? forMood(works, chosen) : [];
  const passage = passages.length ? passages[turn % passages.length] : undefined;
  const saved = passage ? shelf.some((item) => item.id === passage.id) : false;

  const toggle = () => {
    if (!passage) return;
    const next = saved ? shelf.filter((item) => item.id !== passage.id) : [...shelf, passage];
    setShelf(next);
    localStorage.setItem(SHELF_KEY, JSON.stringify(next));
  };

  return (
    <section aria-labelledby="mood-title" className="mood" data-mood={mood ?? undefined}>
      <div className="mood-head">
        <p className="mood-kicker">Спробуй просто зараз</p>
        <h2 id="mood-title" className="font-display">
          Яка ти сьогодні історія?
        </h2>
        <p className="text-quiet">Обери настрій — ми знайдемо уривок, що влучить саме в нього.</p>
      </div>

      <div className="mood-chips" role="group" aria-label="Настрій">
        {MOODS.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={mood === item.id}
            className={`mood-chip ${mood === item.id ? 'is-on' : ''}`}
            onClick={() => {
              setMood(item.id);
              setTurn(0);
            }}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="mood-stage" aria-live="polite">
        <span aria-hidden="true" className="mood-deck" />
        <span aria-hidden="true" className="mood-deck mood-deck-2" />
        {passage ? (
          <article key={passage.id} className="mood-card">
            <span aria-hidden="true" className="mood-quote">
              «
            </span>
            <p className="mood-text font-reading" aria-label={passage.text}>
              {passage.text.split(' ').map((word, at) => (
                <span
                  key={at}
                  aria-hidden="true"
                  className="mood-word"
                  style={{ '--i': Math.min(at, 40) } as CSSProperties}
                >
                  {word}{' '}
                </span>
              ))}
            </p>
            <p className="mood-meta">
              <Link to={`/works/${passage.slug}`} className="mood-title">
                {passage.title}
              </Link>{' '}
              · {passage.author} · {passage.minutes} хв
            </p>
            <div className="mood-actions">
              <button
                type="button"
                aria-pressed={saved}
                className={`mood-save ${saved ? 'is-on' : ''}`}
                onClick={toggle}
              >
                <Bookmark aria-hidden="true" size={18} />
                {saved ? 'На полиці' : 'Зберегти на полицю'}
              </button>
              <button
                type="button"
                className="mood-next"
                disabled={passages.length < 2}
                onClick={() => {
                  setTurn(turn + 1);
                }}
              >
                <RefreshCw aria-hidden="true" size={16} /> Ще один
              </button>
            </div>
          </article>
        ) : (
          {catalogue.isPending && mood ? (
            <div className="mood-card mood-card-empty">
              <Loader label="Шукаємо уривок під настрій…" />
            </div>
          ) : (
          <div className="mood-card mood-card-empty">
            <p>
              {catalogue.isPending && mood
                ? 'Шукаємо уривок…'
                : mood && !works.length
                  ? 'Твори скоро з’являться — зазирни трохи згодом.'
                  : 'Твій уривок з’явиться тут.'}
            </p>
          </div>
          )}
        )}
      </div>

      {shelf.length ? (
        <aside className="mood-shelf" aria-label="Твоя полиця">
          <div className="mood-books" aria-hidden="true">
            {shelf.slice(-6).map((item, at) => (
              <span key={item.id} style={{ '--i': at } as CSSProperties} />
            ))}
          </div>
          <div>
            <p className="mood-shelf-title">
              На твоїй полиці вже {shelf.length}{' '}
              {shelf.length === 1 ? 'твір' : shelf.length < 5 ? 'твори' : 'творів'}
            </p>
            <p className="text-sm text-quiet">
              Поки що вона живе лише в цьому браузері. Зареєструйся, щоб не загубити її й читати
              далі з будь-якого пристрою.
            </p>
          </div>
          <Link to="/register" className="home-cta home-cta-primary mood-join">
            Зберегти назавжди <ArrowRight aria-hidden="true" size={16} />
          </Link>
        </aside>
      ) : null}
    </section>
  );
}
