import './feed.css';
import './work.css';
import './work-paper.css';

import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowUp,
  Bookmark,
  Check,
  Clock,
  Eye,
  Heart,
  MessageCircle,
  Minus,
  Plus,
  Reply,
  Send,
  Share2,
  Type,
  X,
} from 'lucide-react';
import { type CSSProperties, type SyntheticEvent, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';

import { useMe } from '@/features/auth/session';
import { FollowButton } from '@/features/follows/FollowButton';
import { Avatar, hue } from '@/features/shell/AppShell';
import { api, unwrap } from '@/shared/api/client';
import { ErrorState } from '@/shared/components/ErrorState';
import { Loader } from '@/shared/components/Loader';

/*
 * Reading a work. Likes, saves, reactions, follows and comments are not in the API yet: they are kept on
 * this device (marked so), with a few sample comments, so the page already reads as it will.
 */

const REACTIONS = ['❤️', '🔥', '😢', '🤯', '👏'] as const;

interface Comment {
  id: string;
  who: string;
  text: string;
  when: string;
  likes: number;
  replies?: Comment[];
  mine?: boolean;
}

const SAMPLE: Comment[] = [
  {
    id: 's1',
    who: 'Ірина Сад',
    text: 'Перечитала двічі. Останній абзац просто лишився зі мною на весь вечір.',
    when: '2 год тому',
    likes: 12,
    replies: [
      {
        id: 's1r',
        who: 'Тарас Бук',
        text: 'Так! Особливо ця пауза перед фіналом.',
        when: '1 год тому',
        likes: 3,
      },
    ],
  },
  {
    id: 's2',
    who: 'Остап Лист',
    text: 'Дуже кінематографічно. Чекаю на продовження, якщо буде 🙂',
    when: 'вчора',
    likes: 5,
  },
];

function usePersisted<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : initial;
    } catch {
      return initial;
    }
  });
  const set = (next: T) => {
    setValue(next);
    localStorage.setItem(key, JSON.stringify(next));
  };
  return [value, set] as const;
}

/** Runs an action for a signed-in reader; a guest is asked to join instead. `why` finishes "Зареєструйся, щоб …". */
type Gate = (why: string, run: () => void) => void;

function JoinDialog({ why, onClose }: { why: string | null; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const location = useLocation();
  const next = new URLSearchParams({ next: `${location.pathname}${location.search}` }).toString();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (why && !dialog.open) dialog.showModal();
    if (!why && dialog.open) dialog.close();
  }, [why]);
  return (
    // Esc closes it natively; the click only adds closing by the backdrop for pointer users.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <dialog
      ref={ref}
      className="wk-join"
      aria-labelledby="join-title"
      onClose={onClose}
      onClick={(event) => {
        // A click on the backdrop lands on the dialog itself.
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <button type="button" className="wk-join-close" aria-label="Закрити" onClick={onClose}>
        <X aria-hidden="true" size={18} />
      </button>
      <h2 id="join-title">Зареєструйся, щоб {why}</h2>
      <p>
        Читати можна й так. Профіль потрібен, щоб твої вподобання, полиця й коментарі не губились.
      </p>
      <div className="wk-join-actions">
        <Link to={`/register?${next}`} className="feed-pill">
          Зареєструватися
        </Link>
        <Link to={`/sign-in?${next}`} className="feed-ghost">
          Увійти
        </Link>
      </div>
    </dialog>
  );
}

/** How far down the text the reader is, 0…1. */
function useProgress() {
  const [share, setShare] = useState(0);
  useEffect(() => {
    const update = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setShare(max > 0 ? Math.min(1, window.scrollY / max) : 0);
    };
    window.addEventListener('scroll', update, { passive: true });
    return () => {
      window.removeEventListener('scroll', update);
    };
  }, []);
  return share;
}

/** The text of a work with its heading, contents and discussion; `back` is where "До каталогу" returns. */
export function WorkReading({ slug, back }: { slug: string; back: string }) {
  const query = useQuery({
    queryKey: ['work', slug],
    queryFn: () => unwrap(api.GET('/api/v1/works/{slug}', { params: { path: { slug } } })),
  });
  const progress = useProgress();
  const [size, setSize] = usePersisted('escapism.reading-size', 1.15);
  const [liked, setLiked] = usePersisted(`escapism.like.${slug}`, false);
  const [saved, setSaved] = usePersisted(`escapism.save.${slug}`, false);
  const [copied, setCopied] = useState(false);
  const guest = useMe().data === null;
  const [asking, setAsking] = useState<string | null>(null);
  const gate: Gate = (why, run) => {
    if (guest) setAsking(why);
    else run();
  };

  if (query.isPending) return <Loader full label="Відкриваємо твір…" />;
  if (query.isError)
    return (
      <ErrorState
        title="Твір не відкрився"
        onRetry={() => void query.refetch()}
        back={{ to: back, label: 'До каталогу' }}
      />
    );
  const work = query.data;
  const date = new Intl.DateTimeFormat('uk-UA', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(work.published_at));

  const share = () => {
    const url = `${window.location.origin}/works/${work.slug}`;
    if (typeof navigator.share === 'function') void navigator.share({ title: work.title, url });
    else
      void navigator.clipboard.writeText(url).then(() => {
        setCopied(true);
        window.setTimeout(() => {
          setCopied(false);
        }, 1800);
      });
  };

  return (
    <div
      className="wk"
      style={{ '--h': hue(work.title), '--size': `${String(size)}rem` } as CSSProperties}
    >
      <span
        className="wk-progress"
        style={{ transform: `scaleX(${String(progress)})` }}
        aria-hidden="true"
      />

      <Link className="wk-back" to={back} preventScrollReset>
        <ArrowLeft aria-hidden="true" size={16} /> До каталогу
      </Link>

      <header className="wk-hero">
        <span className="feed-cover wk-cover" aria-hidden="true">
          <span>{work.title}</span>
        </span>
        <div className="wk-hero-text">
          <p className="wk-kicker">
            <span className="wk-chip">{work.category?.label ?? 'Твір'}</span>
            <span>
              <Clock aria-hidden="true" size={14} /> {work.minutes} хв
            </span>
            <span>
              <Eye aria-hidden="true" size={14} /> {work.view_count}
            </span>
          </p>
          <h1>{work.title}</h1>
          <AuthorLine alias={work.author.alias} slug={work.author.slug} date={date} gate={gate} />
          {work.summary ? <p className="wk-summary">{work.summary}</p> : null}
          {work.tags.length ? (
            <ul className="wk-tags">
              {work.tags.map((tag) => (
                <li key={tag}>#{tag}</li>
              ))}
            </ul>
          ) : null}
        </div>
      </header>

      <div className="wk-bar" role="toolbar" aria-label="Дії з твором">
        <button
          type="button"
          aria-pressed={liked}
          className={liked ? 'is-on is-love' : ''}
          onClick={() => {
            gate('вподобати твір', () => {
              setLiked(!liked);
            });
          }}
        >
          <Heart aria-hidden="true" size={18} fill={liked ? 'currentColor' : 'none'} />
          <span>{liked ? 'Подобається' : 'Вподобати'}</span>
        </button>
        <button
          type="button"
          aria-pressed={saved}
          className={saved ? 'is-on' : ''}
          onClick={() => {
            gate('зберегти твір на полицю', () => {
              setSaved(!saved);
            });
          }}
        >
          <Bookmark aria-hidden="true" size={18} fill={saved ? 'currentColor' : 'none'} />
          <span>{saved ? 'На полиці' : 'Зберегти'}</span>
        </button>
        <a href="#discussion">
          <MessageCircle aria-hidden="true" size={18} />
          <span>Обговорити</span>
        </a>
        <button type="button" onClick={share}>
          {copied ? (
            <Check aria-hidden="true" size={18} />
          ) : (
            <Share2 aria-hidden="true" size={18} />
          )}
          <span>{copied ? 'Скопійовано' : 'Поділитися'}</span>
        </button>
        <Link to={`/community?share=${encodeURIComponent(work.slug)}`}>
          <Send aria-hidden="true" size={18} />
          <span>В історію</span>
        </Link>
        <span className="wk-size" aria-label="Розмір тексту">
          <button
            type="button"
            aria-label="Менший текст"
            disabled={size <= 0.95}
            onClick={() => {
              setSize(Math.round((size - 0.1) * 100) / 100);
            }}
          >
            <Minus aria-hidden="true" size={14} />
          </button>
          <Type aria-hidden="true" size={16} />
          <button
            type="button"
            aria-label="Більший текст"
            disabled={size >= 1.55}
            onClick={() => {
              setSize(Math.round((size + 0.1) * 100) / 100);
            }}
          >
            <Plus aria-hidden="true" size={14} />
          </button>
        </span>
      </div>

      {work.chapters.length ? (
        <nav className="wk-toc" aria-label="Розділи твору">
          <h2>Зміст</h2>
          <ol>
            {work.chapters.map((chapter) => (
              <li key={chapter.id}>
                <Link to={`/works/${work.slug}/chapters/${String(chapter.position)}`}>
                  <span className="wk-toc-no">{String(chapter.position).padStart(2, '0')}</span>
                  <span>{chapter.title || `Розділ ${String(chapter.position)}`}</span>
                  <small>{chapter.word_count} слів</small>
                </Link>
              </li>
            ))}
          </ol>
        </nav>
      ) : null}

      {work.body ? <article className="wk-prose">{work.body}</article> : null}

      <div className="wk-end" aria-hidden="true">
        <span>❦</span>
      </div>

      <Reactions slug={work.slug} gate={gate} />

      <aside className="wk-author">
        <Avatar name={work.author.alias} size="lg" />
        <div>
          <small>Автор твору</small>
          <Link to={`/authors/${work.author.slug}`}>
            <strong>{work.author.alias}</strong>
          </Link>
        </div>
        <Follow slug={work.author.slug} gate={gate} />
      </aside>

      <Discussion slug={work.slug} gate={gate} guest={guest} />

      <JoinDialog
        why={asking}
        onClose={() => {
          setAsking(null);
        }}
      />

      <button
        type="button"
        className={`wk-top ${progress > 0.15 ? 'is-shown' : ''}`}
        aria-label="Нагору"
        onClick={() => {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      >
        <ArrowUp aria-hidden="true" size={18} />
      </button>
    </div>
  );
}

function AuthorLine({
  alias,
  slug,
  date,
  gate,
}: {
  alias: string;
  slug: string;
  date: string;
  gate: Gate;
}) {
  return (
    <p className="wk-byline">
      <Avatar name={alias} size="sm" />
      <span>
        <Link to={`/authors/${slug}`}>{alias}</Link>
        <small>{date}</small>
      </span>
      <Follow slug={slug} gate={gate} compact />
    </p>
  );
}

function Follow({ slug, gate, compact }: { slug: string; gate: Gate; compact?: boolean }) {
  const me = useMe().data;
  const author = useQuery({
    queryKey: ['author', slug],
    queryFn: () => unwrap(api.GET('/api/v1/authors/{slug}', { params: { path: { slug } } })),
  });
  return (
    <FollowButton
      slug={slug}
      following={author.data?.following ?? false}
      compact={compact}
      onGuest={
        me
          ? undefined
          : () => {
              gate('стежити за автором', () => undefined);
            }
      }
    />
  );
}

function Reactions({ slug, gate }: { slug: string; gate: Gate }) {
  const [mine, setMine] = usePersisted<string | null>(`escapism.react.${slug}`, null);
  const base = [hue(slug) % 9, 4, 2, 1, 6];
  return (
    <section className="wk-reactions" aria-label="Реакції">
      <p>Як тобі текст?</p>
      <div>
        {REACTIONS.map((emoji, at) => (
          <button
            key={emoji}
            type="button"
            aria-pressed={mine === emoji}
            className={mine === emoji ? 'is-on' : ''}
            onClick={() => {
              gate('відреагувати на текст', () => {
                setMine(mine === emoji ? null : emoji);
              });
            }}
          >
            <span className="wk-emoji">{emoji}</span>
            <small>{(base[at] ?? 0) + (mine === emoji ? 1 : 0)}</small>
          </button>
        ))}
      </div>
    </section>
  );
}

function Discussion({ slug, gate, guest }: { slug: string; gate: Gate; guest: boolean }) {
  const me = useMe().data;
  const [mine, setMine] = usePersisted<Comment[]>(`escapism.comments.${slug}`, []);
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [order, setOrder] = useState<'new' | 'top'>('top');
  const alias = me?.alias ?? 'Ти';

  const all = [...mine, ...SAMPLE];
  // Your own comments stay on top, so a fresh one is never lost at the bottom.
  const shown = order === 'top' ? [...mine, ...[...SAMPLE].sort((a, b) => b.likes - a.likes)] : all;
  const total = all.reduce((sum, comment) => sum + 1 + (comment.replies?.length ?? 0), 0);

  const submit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const body = text.trim();
    if (!body) return;
    const comment: Comment = {
      id: crypto.randomUUID(),
      who: alias,
      text: body,
      when: 'щойно',
      likes: 0,
      mine: true,
    };
    if (replyTo) {
      const target = mine.find((item) => item.id === replyTo);
      if (target) {
        setMine(
          mine.map((item) =>
            item.id === replyTo ? { ...item, replies: [...(item.replies ?? []), comment] } : item,
          ),
        );
      } else {
        // A reply to a sample comment is kept as its own thread that quotes it.
        const quoted = SAMPLE.find((item) => item.id === replyTo);
        setMine([{ ...comment, text: `@${quoted?.who ?? ''} ${body}` }, ...mine]);
      }
    } else setMine([comment, ...mine]);
    setText('');
    setReplyTo(null);
  };

  return (
    <section id="discussion" className="wk-talk" aria-labelledby="talk-title">
      <header className="wk-talk-head">
        <h2 id="talk-title">
          Обговорення <span>{total}</span>
        </h2>
        <div className="wk-sort" role="tablist" aria-label="Порядок">
          <button
            type="button"
            role="tab"
            aria-selected={order === 'top'}
            onClick={() => {
              setOrder('top');
            }}
          >
            Найкращі
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={order === 'new'}
            onClick={() => {
              setOrder('new');
            }}
          >
            Нові
          </button>
        </div>
      </header>

      {guest ? (
        <button
          type="button"
          className="wk-compose wk-compose-guest"
          onClick={() => {
            gate('долучитися до обговорення', () => undefined);
          }}
        >
          <MessageCircle aria-hidden="true" size={18} />
          <span>Поділись враженням від тексту…</span>
          <small>Потрібен профіль</small>
        </button>
      ) : (
        <form className="wk-compose" onSubmit={submit}>
          <Avatar name={alias} />
          <div>
            {replyTo ? (
              <p className="wk-replying">
                <Reply aria-hidden="true" size={13} /> Відповідь для{' '}
                {all.find((item) => item.id === replyTo)?.who}
                <button
                  type="button"
                  onClick={() => {
                    setReplyTo(null);
                  }}
                >
                  Скасувати
                </button>
              </p>
            ) : null}
            <label htmlFor="comment" className="sr-only">
              Коментар
            </label>
            <textarea
              id="comment"
              value={text}
              rows={text ? 3 : 1}
              maxLength={2000}
              placeholder="Поділись враженням від тексту…"
              onChange={(event) => {
                setText(event.target.value);
              }}
            />
            <footer>
              <small>Поки коментарі бачиш лише ти — збережено на цьому пристрої</small>
              <button type="submit" className="feed-pill" disabled={!text.trim()}>
                Надіслати
              </button>
            </footer>
          </div>
        </form>
      )}

      <ul className="wk-comments">
        {shown.map((comment) => (
          <CommentItem
            key={comment.id}
            comment={comment}
            gate={gate}
            onReply={() => {
              gate('відповісти на коментар', () => {
                setReplyTo(comment.id);
                document.getElementById('comment')?.focus();
              });
            }}
            onDelete={
              comment.mine
                ? () => {
                    setMine(mine.filter((item) => item.id !== comment.id));
                  }
                : undefined
            }
          />
        ))}
      </ul>
    </section>
  );
}

function CommentItem({
  comment,
  gate,
  onReply,
  onDelete,
}: {
  comment: Comment;
  gate: Gate;
  onReply?: (() => void) | undefined;
  onDelete?: (() => void) | undefined;
}) {
  const [liked, setLiked] = useState(false);
  return (
    <li className={`wk-comment ${comment.mine ? 'is-mine' : ''}`}>
      <Avatar name={comment.who} size="sm" />
      <div>
        <p className="wk-comment-head">
          <strong>{comment.who}</strong>
          {comment.mine ? <span className="wk-you">ти</span> : null}
          <small>{comment.when}</small>
        </p>
        <p className="wk-comment-text">{comment.text}</p>
        <p className="wk-comment-actions">
          <button
            type="button"
            aria-pressed={liked}
            className={liked ? 'is-on' : ''}
            onClick={() => {
              gate('вподобати коментар', () => {
                setLiked(!liked);
              });
            }}
          >
            <Heart aria-hidden="true" size={14} fill={liked ? 'currentColor' : 'none'} />{' '}
            {comment.likes + (liked ? 1 : 0)}
          </button>
          {onReply ? (
            <button type="button" onClick={onReply}>
              <Reply aria-hidden="true" size={14} /> Відповісти
            </button>
          ) : null}
          {onDelete ? (
            <button type="button" onClick={onDelete}>
              Видалити
            </button>
          ) : null}
        </p>
        {comment.replies?.length ? (
          <ul className="wk-replies">
            {comment.replies.map((reply) => (
              <CommentItem key={reply.id} comment={reply} gate={gate} />
            ))}
          </ul>
        ) : null}
      </div>
    </li>
  );
}
