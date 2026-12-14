import { ArrowRight, Bookmark, RefreshCw } from 'lucide-react';
import { type CSSProperties, useState } from 'react';
import { Link } from 'react-router';

/*
 * The hook for visitors: pick a mood, get a passage that fits it, and save it to a shelf. The shelf
 * lives on this device; keeping it for good is what registering offers.
 */

type Passage = { id: string; text: string; title: string; author: string; minutes: number };

const MOODS: { id: string; label: string; passages: Passage[] }[] = [
  {
    id: 'cosy',
    label: 'Затишно',
    passages: [
      {
        id: 'cosy-1',
        text: 'Чайник зашепотів раніше, ніж я встигла засумувати. Так у нашому домі завжди: тепло приходить на пів хвилини швидше за смуток.',
        title: 'Пів хвилини тепла',
        author: 'Оля Вербицька',
        minutes: 6,
      },
      {
        id: 'cosy-2',
        text: 'Бабуся складала листи в бляшанку з-під печива. Казала, що слова теж треба тримати там, де пахне ваніллю, — тоді вони не черствіють.',
        title: 'Бляшанка',
        author: 'Назар Ткач',
        minutes: 4,
      },
    ],
  },
  {
    id: 'restless',
    label: 'Тривожно',
    passages: [
      {
        id: 'restless-1',
        text: 'Ліфт зупинився між поверхами, і світло блимнуло рівно тричі. Я вже чув цей ритм — минулої ночі, крізь стіну, з порожньої квартири.',
        title: 'Тринадцятий без номера',
        author: 'Марко Лісовий',
        minutes: 12,
      },
      {
        id: 'restless-2',
        text: 'На мапі місто закінчувалося річкою. Але того ранку за річкою з’явилися дахи, і з одного з них хтось махав мені моїм же шарфом.',
        title: 'Протилежний берег',
        author: 'Яна Остапчук',
        minutes: 9,
      },
    ],
  },
  {
    id: 'love',
    label: 'Закохано',
    passages: [
      {
        id: 'love-1',
        text: 'Ти сказав «до завтра» так, ніби завтра — це місце, і ми обоє знаємо адресу.',
        title: 'Адреса',
        author: 'Христина Мельник',
        minutes: 3,
      },
      {
        id: 'love-2',
        text: 'Ми ділили навушники в нічному потязі, і кожна станція звучала як приспів, який хочеться почути ще раз.',
        title: 'Нічний на Ворохту',
        author: 'Денис Гай',
        minutes: 7,
      },
    ],
  },
  {
    id: 'sad',
    label: 'Сумно',
    passages: [
      {
        id: 'sad-1',
        text: 'Його пальто досі висить у передпокої. Я не прибираю: хай хоч щось у цьому домі чекає так само вперто, як я.',
        title: 'Передпокій',
        author: 'Ірина Чорна',
        minutes: 5,
      },
      {
        id: 'sad-2',
        text: 'Восени тато вчив мене відпускати повітряних зміїв. Тепер я розумію: він учив мене відпускати.',
        title: 'Змій',
        author: 'Остап Ярема',
        minutes: 4,
      },
    ],
  },
  {
    id: 'brave',
    label: 'Сміливо',
    passages: [
      {
        id: 'brave-1',
        text: 'Карта брехала, компас мовчав, а дракон виявився меншим, ніж його слава. Головне — не показати йому, що я теж.',
        title: 'Менший за славу',
        author: 'Тарас Вітрич',
        minutes: 15,
      },
      {
        id: 'brave-2',
        text: 'Вона вийшла на сцену без жодного рядка в голові — і вперше за роки сказала щось справді своє.',
        title: 'Без суфлера',
        author: 'Леся Гордій',
        minutes: 8,
      },
    ],
  },
];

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

  const chosen = MOODS.find((item) => item.id === mood);
  const passage = chosen ? chosen.passages[turn % chosen.passages.length] : undefined;
  const saved = passage ? shelf.some((item) => item.id === passage.id) : false;

  const toggle = () => {
    if (!passage) return;
    const next = saved ? shelf.filter((item) => item.id !== passage.id) : [...shelf, passage];
    setShelf(next);
    localStorage.setItem(SHELF_KEY, JSON.stringify(next));
  };

  return (
    <section aria-labelledby="mood-title" className="mood">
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
        {passage ? (
          <article key={passage.id} className="mood-card">
            <span aria-hidden="true" className="mood-quote">
              «
            </span>
            <p className="mood-text font-reading">{passage.text}</p>
            <p className="mood-meta">
              <strong>{passage.title}</strong> · {passage.author} · {passage.minutes} хв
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
                onClick={() => {
                  setTurn(turn + 1);
                }}
              >
                <RefreshCw aria-hidden="true" size={16} /> Ще один
              </button>
            </div>
          </article>
        ) : (
          <div className="mood-card mood-card-empty">
            <p>Твій уривок з’явиться тут.</p>
          </div>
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
