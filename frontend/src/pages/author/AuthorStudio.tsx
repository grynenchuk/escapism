import './studio.css';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  BookMarked,
  Eye,
  FileText,
  Flame,
  Newspaper,
  PenLine,
  Pin,
  PinOff,
  Shuffle,
  Target,
  Gamepad2,
  Send,
  Trash2,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import { type CSSProperties, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';

import { useMe } from '@/features/auth/session';
import { hue } from '@/features/shell/AppShell';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { coverImage } from '@/shared/lib/coverImage';
import { Skeleton } from '@/shared/components/Loader';
import { SearchField } from '@/shared/components/SearchField';
import { Notice } from '@/shared/components/Notice';
import { Guide, type GuideItem } from '@/shared/components/Guide';
import { askConfirm } from '@/shared/popups/popups';

import { AUTHOR_TOOLS } from './authorTools';

const GUIDE: GuideItem[] = [
  {
    title: 'Як додати твір',
    text: 'Напиши назву й натисни «Писати». Відкриється чернетка: її бачиш лише ти, і вона зберігається сама.',
  },
  {
    title: 'Як показати читачам',
    text: 'Коли текст готовий, натисни «Опублікувати». Для цього потрібен відкритий профіль.',
  },
  {
    title: 'Як виправити',
    text: 'Натисни «Редагувати», навіть якщо твір уже опублікований: зміни з’являться для читачів після «Зберегти», а посилання залишиться тим самим.',
  },
  {
    title: 'Конкурси',
    text: 'Вірш на конкурс подають на сторінці конкурсу. Змінити його можна до кінця прийому.',
  },
];

type Draft = components['schemas']['WorkDraft'];
type Format = Draft['format'];

const FORMATS: { id: Format; label: string; hint: string; icon: LucideIcon }[] = [
  { id: 'post', label: 'Допис', hint: 'Вірш, мініатюра, думка', icon: PenLine },
  { id: 'article', label: 'Стаття', hint: 'Есей, огляд, роздум', icon: Newspaper },
  { id: 'book', label: 'Книжка', hint: 'Великий текст з розділами', icon: BookMarked },
];

const FORMAT_LABEL: Record<Format, string> = { post: 'Допис', article: 'Стаття', book: 'Книжка' };

/** Where a text stands, in words: who sees it right now. */
function stateOf(work: Draft): { tone: string; label: string; note: string } {
  if (work.hidden_reason)
    return { tone: 'hidden', label: 'Приховано', note: `Читачі не бачать: ${work.hidden_reason}` };
  if (work.status === 'published')
    return { tone: 'published', label: 'Опубліковано', note: 'Бачать читачі' };
  return { tone: 'draft', label: 'Чернетка', note: 'Бачиш лише ти' };
}

const PROMPTS = [
  'Лист, який ніхто не мав прочитати',
  'Місто, що прокидається без тебе',
  'Останній трамвай до моря',
  'Розмова з собою десятирічним',
  'Річ, яку ти так і не повернув',
  'Запах дому після довгої дороги',
  'Ніч, коли вимкнули світло',
  'Двері, які завжди були зачинені',
  'Що бачить старий ліхтар',
  'Слово, яке ти боїшся сказати',
];

const GOAL_KEY = 'escapism.daily-goal';
const DAY = 86_400_000;
const MAX_GOAL = 100_000;

function isGoal(value: number): boolean {
  return Number.isInteger(value) && value >= 1 && value <= MAX_GOAL;
}

function words(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

function dayKey(date: Date | string): string {
  return new Date(date).toISOString().slice(0, 10);
}

function plural(n: number, one: string, few: string, many: string): string {
  const tens = n % 100;
  const last = n % 10;
  if (tens > 10 && tens < 20) return many;
  if (last === 1) return one;
  if (last >= 2 && last <= 4) return few;
  return many;
}

/** Counts up from zero when the number first appears. */
function useCountUp(target: number, duration = 900): number {
  const [value, setValue] = useState(0);
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  useEffect(() => {
    if (still) return;
    let frame = 0;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      setValue(Math.round(target * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [target, duration, still]);
  return still ? target : value;
}

export function AuthorStudio() {
  const me = useMe().data;
  const client = useQueryClient();
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const [promptTyping, setPromptTyping] = useState(false);
  const typingRef = useRef<number | null>(null);
  const { hash } = useLocation();
  // "Новий твір" from the menu lands here: take the writer straight to the title field.
  useEffect(() => {
    if (hash !== '#new') return;
    const field = document.getElementById('draft-title');
    field?.scrollIntoView({ block: 'center' });
    field?.focus({ preventScroll: true });
  }, [hash]);
  useEffect(
    () => () => {
      if (typingRef.current !== null) window.clearInterval(typingRef.current);
    },
    [],
  );
  const [format, setFormat] = useState<Format>('post');
  const [prompt, setPrompt] = useState<string>(
    () => PROMPTS[Math.floor(Math.random() * PROMPTS.length)] ?? '',
  );
  const [filter, setFilter] = useState<'all' | 'draft' | 'published'>('all');
  const [query, setQuery] = useState('');
  const drafts = useQuery({
    queryKey: ['my-works'],
    queryFn: () => unwrap(api.GET('/api/v1/me/works')),
  });
  const create = useMutation({
    mutationFn: () => unwrap(api.POST('/api/v1/me/works', { body: { format, title } })),
    onSuccess: async (draft) => {
      setTitle('');
      await client.invalidateQueries({ queryKey: ['my-works'] });
      await navigate(`/author/works/${draft.id}`);
    },
  });

  const [now] = useState(() => Date.now());
  const all = useMemo(() => drafts.data ?? [], [drafts.data]);
  const stats = useMemo(() => {
    const today = dayKey(new Date(now));
    const days = new Set(all.map((work) => dayKey(work.updated_at)));
    all.forEach((work) => days.add(dayKey(work.created_at)));
    let streak = 0;
    // A day without writing yet does not break the streak until it is over.
    for (let at = days.has(today) ? 0 : 1; days.has(dayKey(new Date(now - at * DAY))); at++)
      streak++;
    return {
      drafts: all.filter((work) => work.status === 'draft').length,
      published: all.filter((work) => work.status === 'published').length,
      words: all.reduce((sum, work) => sum + words(work.body), 0),
      today: all
        .filter((work) => dayKey(work.updated_at) === today)
        .reduce((sum, work) => sum + words(work.body), 0),
      streak,
      days,
    };
  }, [all, now]);

  const shown = all
    .filter((work) => filter === 'all' || work.status === filter)
    .filter((work) => (work.title || '').toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));

  // The text to go back to: the draft touched last, or the last work when no draft is left.
  const latest = [...all].sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  const resume = latest.find((work) => work.status === 'draft') ?? latest[0];

  const alias = me?.alias ?? 'авторе';
  const canPublish = Boolean(me?.may_publish_directly && me.is_public);
  const publishHint =
    me && !me.is_public ? 'Відкрий профіль, щоб читачі бачили опубліковане.' : undefined;

  return (
    <div className="studio">
      <header className="studio-hero">
        <p className="studio-kicker">
          <PenLine aria-hidden="true" size={15} /> Творча майстерня
        </p>
        <h1 id="studio-title">
          {alias}, <span>що напишемо</span> сьогодні?
        </h1>
      </header>

      <div className={`studio-start ${resume ? 'has-resume' : ''}`}>
        {resume ? <Resume work={resume} /> : null}

        <section className="studio-panel studio-create" aria-labelledby="create-title">
          <h2 id="create-title">Почати новий текст</h2>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              create.mutate();
            }}
          >
            <fieldset className="studio-formats">
              <legend className="sr-only">Тип твору</legend>
              {FORMATS.map(({ id, label, hint, icon: Icon }) => (
                <label key={id} className={`studio-format ${format === id ? 'is-on' : ''}`}>
                  <input
                    type="radio"
                    name="format"
                    value={id}
                    checked={format === id}
                    onChange={() => {
                      setFormat(id);
                    }}
                  />
                  <Icon aria-hidden="true" size={24} />
                  <strong>{label}</strong>
                  <small>{hint}</small>
                </label>
              ))}
            </fieldset>
            <label htmlFor="draft-title" className="studio-label">
              Назва твору
            </label>
            <div className="studio-title-row">
              <input
                id="draft-title"
                value={title}
                maxLength={180}
                required
                placeholder={prompt}
                className={promptTyping ? 'is-prompt-typing' : undefined}
                onChange={(event) => {
                  if (typingRef.current !== null) {
                    window.clearInterval(typingRef.current);
                    typingRef.current = null;
                  }
                  setPromptTyping(false);
                  setTitle(event.target.value);
                }}
              />
              {promptTyping ? (
                <span className="studio-title-typing" aria-hidden="true">
                  {title.split(' ').map((word, index, words) => (
                    <span
                      key={`${String(index)}-${word}`}
                      className={index === words.length - 1 ? 'is-entering' : undefined}
                    >
                      {word}
                      {index < words.length - 1 ? ' ' : ''}
                    </span>
                  ))}
                </span>
              ) : null}
            </div>
            {create.isError ? <Notice tone="error" title={create.error.message} /> : null}
            <div className="studio-prompt">
              <Gamepad2 aria-hidden="true" size={18} />
              <p>
                <small>Ідея на сьогодні</small>
                <span key={prompt}>{prompt}</span>
              </p>
              <button
                type="button"
                aria-label="Інша ідея"
                onClick={() => {
                  let next = prompt;
                  while (next === prompt)
                    next = PROMPTS[Math.floor(Math.random() * PROMPTS.length)] ?? prompt;
                  setPrompt(next);
                }}
              >
                <Shuffle aria-hidden="true" size={17} />
              </button>
              <button
                type="button"
                className="studio-prompt-use"
                onClick={() => {
                  if (typingRef.current !== null) window.clearInterval(typingRef.current);
                  const words = prompt.trim().split(/\s+/);
                  let shown = 0;
                  setTitle('');
                  setPromptTyping(true);
                  const revealNextWord = () => {
                    shown += 1;
                    setTitle(words.slice(0, shown).join(' '));
                    if (shown >= words.length && typingRef.current !== null) {
                      window.clearInterval(typingRef.current);
                      typingRef.current = null;
                      window.setTimeout(() => {
                        setPromptTyping(false);
                      }, 360);
                    }
                  };
                  revealNextWord();
                  if (words.length > 1) typingRef.current = window.setInterval(revealNextWord, 180);
                }}
              >
                Взяти
              </button>
            </div>
            <button type="submit" className="feed-pill studio-submit" disabled={create.isPending}>
              {create.isPending ? 'Створюємо…' : 'Писати'}{' '}
              <ArrowRight aria-hidden="true" size={16} />
            </button>
          </form>
        </section>
      </div>

      <div className="studio-columns">
        <div className="studio-main">
          <section className="studio-panel" aria-labelledby="works-title">
            <header className="studio-works-head">
              <h2 id="works-title">Мої тексти</h2>
              <div className="studio-tabs" role="tablist" aria-label="Показати">
                {(
                  [
                    ['all', 'Усі', all.length],
                    ['draft', 'Чернетки', stats.drafts],
                    ['published', 'Опубліковані', stats.published],
                  ] as const
                ).map(([id, label, count]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={filter === id}
                    className={filter === id ? 'is-on' : ''}
                    onClick={() => {
                      setFilter(id);
                    }}
                  >
                    {label} <span>{count}</span>
                  </button>
                ))}
              </div>
              <SearchField
                className="studio-search"
                label="Пошук за назвою"
                placeholder="Знайти текст…"
                value={query}
                onChange={setQuery}
              />
              <Link to="/author#new" className="feed-pill studio-create-btn">
                <PenLine aria-hidden="true" size={16} /> Створити
              </Link>
            </header>

            {drafts.isPending ? (
              <Skeleton variant="line" count={3} label="Завантажуємо тексти…" />
            ) : null}
            {drafts.isError ? <Notice tone="error" title={drafts.error.message} /> : null}

            {drafts.data && shown.length === 0 ? (
              <div className="studio-empty">
                <FileText aria-hidden="true" size={40} />
                <p>
                  {all.length === 0
                    ? 'Тут з’явиться твій перший текст. Чиста сторінка — найкращий початок.'
                    : 'Нічого не знайшлося. Спробуй іншу назву чи фільтр.'}
                </p>
              </div>
            ) : null}

            <ul className="studio-works">
              {shown.map((work, at) => (
                <li key={work.id} data-reveal style={{ '--i': Math.min(at, 8) } as CSSProperties}>
                  <WorkTile work={work} canPublish={canPublish} publishHint={publishHint} />
                </li>
              ))}
            </ul>
          </section>

          {/* Open for a newcomer, folded once there are texts of one's own. */}
          {drafts.data ? <Guide items={GUIDE} folded={all.length > 0} /> : null}
        </div>

        <aside className="studio-aside" aria-label="Інструменти й поступ">
          <section className="studio-panel" aria-labelledby="ready-title">
            <h2 id="ready-title">Інструменти</h2>
            <ul className="studio-tools">
              {AUTHOR_TOOLS.filter(({ to }) => to.startsWith('/author/')).map(
                ({ icon: Icon, title: name, text, to }) => (
                  <li key={to}>
                    <Link to={to}>
                      <Icon aria-hidden="true" size={18} />
                      <strong>{name}</strong>
                      <small>{text}</small>
                    </Link>
                  </li>
                ),
              )}
            </ul>
            <ul className="studio-more" aria-label="Нагороди й змагання">
              {AUTHOR_TOOLS.filter(({ to }) => !to.startsWith('/author/')).map(
                ({ icon: Icon, title: name, text, to }) => (
                  <li key={to}>
                    <Link to={to} title={text}>
                      <Icon aria-hidden="true" size={15} />
                      {name}
                    </Link>
                  </li>
                ),
              )}
            </ul>
          </section>

          <GoalPanel today={stats.today} days={stats.days} now={now} />

          <section className="studio-panel" aria-labelledby="stats-title">
            <h2 id="stats-title">Мій поступ</h2>
            <dl className="studio-stats">
              <Stat
                value={stats.drafts}
                label={plural(stats.drafts, 'чернетка', 'чернетки', 'чернеток')}
              />
              <Stat
                value={stats.published}
                label={plural(stats.published, 'опублікований', 'опубліковані', 'опублікованих')}
              />
              <Stat value={stats.words} label={plural(stats.words, 'слово', 'слова', 'слів')} />
              <Stat
                value={stats.streak}
                label={`${plural(stats.streak, 'день', 'дні', 'днів')} поспіль`}
                flame
              />
            </dl>
          </section>
        </aside>
      </div>
    </div>
  );
}

function Resume({ work }: { work: Draft }) {
  const count = words(work.body);
  const state = stateOf(work);
  const isDraft = work.status === 'draft';
  return (
    <section className="studio-resume" aria-labelledby="resume-title">
      <h2 id="resume-title">Продовжити останній</h2>
      <p className="studio-work-meta">
        <span className={`studio-chip is-${state.tone}`}>{state.label}</span>
        <span>{FORMAT_LABEL[work.format]}</span>
      </p>
      <p className="studio-resume-title">{work.title || 'Без назви'}</p>
      <p className="studio-work-foot">
        {count.toLocaleString('uk-UA')} {plural(count, 'слово', 'слова', 'слів')} · оновлено{' '}
        {new Date(work.updated_at).toLocaleDateString('uk-UA')}
      </p>
      <div className="studio-resume-actions">
        <Link to={`/author/works/${work.id}`} className="feed-pill studio-resume-go">
          {isDraft ? 'Писати далі' : 'Відкрити в редакторі'}
          <ArrowRight aria-hidden="true" size={16} />
        </Link>
        {work.format === 'book' ? (
          <Link to={`/author/works/${work.id}/chapters`} className="studio-act">
            <BookMarked aria-hidden="true" size={15} /> До розділів
          </Link>
        ) : null}
      </div>
    </section>
  );
}

function Stat({ value, label, flame }: { value: number; label: string; flame?: boolean }) {
  const shown = useCountUp(value);
  return (
    <div className={`studio-stat ${flame && value > 0 ? 'is-hot' : ''}`}>
      <dt className="sr-only">{label}</dt>
      <dd>
        {flame ? <Flame aria-hidden="true" size={20} /> : null}
        <strong>{shown.toLocaleString('uk-UA')}</strong>
        <span aria-hidden="true">{label}</span>
      </dd>
    </div>
  );
}

/** The daily goal lives on this device until the API keeps writing sessions. */
function GoalPanel({ today, days, now }: { today: number; days: Set<string>; now: number }) {
  const [goal, setGoal] = useState(() => {
    const kept = Number(localStorage.getItem(GOAL_KEY));
    return isGoal(kept) ? kept : 300;
  });
  const [typed, setTyped] = useState(() => String(goal));
  const save = (next: number) => {
    setGoal(next);
    localStorage.setItem(GOAL_KEY, String(next));
  };
  const share = Math.min(1, today / goal);
  const ring = 2 * Math.PI * 52;
  const weeks = 12;
  const start = now - (weeks * 7 - 1) * DAY;
  return (
    <section className="studio-panel studio-goal" aria-labelledby="goal-title">
      <h2 id="goal-title">
        <Target aria-hidden="true" size={18} /> Ціль на день
      </h2>
      <div className="studio-ring">
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <circle cx="60" cy="60" r="52" className="studio-ring-track" />
          <circle
            cx="60"
            cy="60"
            r="52"
            className="studio-ring-fill"
            strokeDasharray={ring}
            strokeDashoffset={ring * (1 - share)}
          />
        </svg>
        <p>
          <strong>{Math.round(share * 100)}%</strong>
          <small>
            {today} / {goal} слів
          </small>
        </p>
      </div>
      <label className="studio-goal-pick">
        <span>Моя норма, слів</span>
        <input
          type="number"
          inputMode="numeric"
          min={1}
          max={MAX_GOAL}
          step={1}
          value={typed}
          onChange={(event) => {
            const text = event.target.value;
            setTyped(text);
            // The field may be empty or half typed: only a whole number in range becomes the goal.
            if (isGoal(Number(text))) save(Number(text));
          }}
          onBlur={() => {
            setTyped(String(goal));
          }}
        />
      </label>
      <div className="studio-goal-presets" role="group" aria-label="Готові норми">
        {[100, 300, 500, 1000, 2000].map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={goal === n}
            onClick={() => {
              setTyped(String(n));
              save(n);
            }}
          >
            {n}
          </button>
        ))}
      </div>
      <div className="studio-heat" aria-label="Дні, коли ти писав, за останні 12 тижнів">
        {Array.from({ length: weeks * 7 }, (_, at) => {
          const key = dayKey(new Date(start + at * DAY));
          return (
            <span
              key={key}
              title={key}
              className={days.has(key) ? 'is-on' : ''}
              style={{ '--i': at } as CSSProperties}
            />
          );
        })}
      </div>
      <p className="studio-quiet">Рахуємо слова в текстах, які ти змінював сьогодні.</p>
    </section>
  );
}

function WorkTile({
  work,
  canPublish,
  publishHint,
}: {
  work: Draft;
  canPublish: boolean;
  publishHint: string | undefined;
}) {
  const client = useQueryClient();
  const count = words(work.body);
  const isPublished = work.status === 'published';
  const state = stateOf(work);
  const refresh = async () => {
    await client.invalidateQueries({ queryKey: ['my-works'] });
  };
  const publish = useMutation({
    mutationFn: () =>
      unwrap(
        api.POST('/api/v1/manage/works/{work_id}/publish', {
          params: { path: { work_id: work.id } },
        }),
      ),
    onSuccess: refresh,
  });
  const unpublish = useMutation({
    mutationFn: () =>
      unwrap(
        api.POST('/api/v1/manage/works/{work_id}/unpublish', {
          params: { path: { work_id: work.id } },
        }),
      ),
    onSuccess: refresh,
  });
  const pin = useMutation({
    mutationFn: () => {
      const params = { path: { work_id: work.id } };
      return unwrap(
        work.pinned
          ? api.DELETE('/api/v1/manage/works/{work_id}/pin', { params })
          : api.PUT('/api/v1/manage/works/{work_id}/pin', { params }),
      );
    },
    onSuccess: refresh,
  });
  const remove = useMutation({
    mutationFn: () =>
      unwrap(
        api.DELETE('/api/v1/manage/works/{work_id}', { params: { path: { work_id: work.id } } }),
      ),
    onSuccess: refresh,
  });
  const busy = publish.isPending || unpublish.isPending || pin.isPending || remove.isPending;
  const error = publish.error ?? unpublish.error ?? pin.error ?? remove.error;
  const title = work.title || 'Без назви';

  return (
    <article className="studio-work">
      <span
        className={`feed-cover studio-work-cover ${work.cover_url ? 'has-picture' : ''}`}
        style={
          { '--h': hue(work.title || work.id), ...coverImage(work.cover_url) } as CSSProperties
        }
      >
        <span>{title}</span>
      </span>
      <div className="studio-work-body">
        <p className="studio-work-meta">
          <span className={`studio-chip is-${state.tone}`}>{state.label}</span>
          <span>{FORMAT_LABEL[work.format]}</span>
        </p>
        <p className="studio-work-state">{state.note}</p>
        <h3>
          {/* The title of a published work opens it as readers see it; editing has its own button. */}
          <Link to={isPublished ? `/works/${work.slug}` : `/author/works/${work.id}`}>{title}</Link>
        </h3>
        {work.summary ? <p className="studio-work-summary">{work.summary}</p> : null}
        <p className="studio-work-foot">
          {count.toLocaleString('uk-UA')} {plural(count, 'слово', 'слова', 'слів')} · оновлено{' '}
          {new Date(work.updated_at).toLocaleDateString('uk-UA')}
        </p>
      </div>
      <div className="studio-work-actions">
        {isPublished ? (
          <>
            <Link to={`/author/works/${work.id}`} className="studio-act">
              <PenLine aria-hidden="true" size={15} /> Редагувати
            </Link>
            <Link to={`/works/${work.slug}`} className="studio-act">
              <Eye aria-hidden="true" size={15} /> Як бачать читачі
            </Link>
            <button
              type="button"
              className="studio-act"
              disabled={busy}
              onClick={() => {
                pin.mutate();
              }}
            >
              {work.pinned ? (
                <PinOff aria-hidden="true" size={15} />
              ) : (
                <Pin aria-hidden="true" size={15} />
              )}
              {work.pinned ? 'Відкріпити' : 'Закріпити'}
            </button>
            <button
              type="button"
              className="studio-act"
              disabled={busy}
              onClick={() => {
                unpublish.mutate();
              }}
            >
              <Undo2 aria-hidden="true" size={15} />
              {unpublish.isPending ? 'Повертаємо…' : 'Назад у чернетки'}
            </button>
          </>
        ) : (
          <>
            <Link to={`/author/works/${work.id}`} className="studio-act">
              <PenLine aria-hidden="true" size={15} /> Редагувати
            </Link>
            {canPublish ? (
              <button
                type="button"
                className="studio-act is-primary"
                disabled={busy}
                onClick={() => {
                  publish.mutate();
                }}
              >
                <Send aria-hidden="true" size={15} />
                {publish.isPending ? 'Публікуємо…' : 'Опублікувати'}
              </button>
            ) : publishHint ? (
              <span className="studio-work-hint">{publishHint}</span>
            ) : null}
          </>
        )}
        {work.format === 'book' ? (
          <Link to={`/author/works/${work.id}/chapters`} className="studio-act">
            <BookMarked aria-hidden="true" size={15} /> Розділи
          </Link>
        ) : null}
        <button
          type="button"
          className="studio-act is-danger"
          disabled={busy}
          onClick={() => {
            void askConfirm({
              title: `Видалити «${title}»?`,
              message: 'Цю дію не можна скасувати.',
              confirmLabel: 'Видалити',
              danger: true,
            }).then((yes) => {
              if (yes) remove.mutate();
            });
          }}
        >
          <Trash2 aria-hidden="true" size={15} />
          {remove.isPending ? 'Видаляємо…' : 'Видалити'}
        </button>
      </div>
      {error ? (
        <p className="studio-work-error" role="alert">
          {error.message}
        </p>
      ) : null}
    </article>
  );
}
