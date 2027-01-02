import './feed.css';
import './work.css';
import './work-paper.css';
import './verse.css';

import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  Bookmark,
  Check,
  Flag,
  Clock,
  Eye,
  MessageCircle,
  Minus,
  Plus,
  Send,
  Share2,
  Type,
} from 'lucide-react';
import { type CSSProperties, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation, useNavigate } from 'react-router';

import { UserBadge } from '@/features/economy/Cosmetics';
import { WorkEditorial } from '@/features/editorial/Editorial';
import { useMe } from '@/features/auth/session';
import { ReportButton } from '@/features/feedback/ReportButton';
import { FollowButton } from '@/features/follows/FollowButton';
import { Avatar, hue } from '@/features/shell/AppShell';
import '@/features/social/social.css';
import { useWorkDiscussion } from '@/features/social/social';
import { ShareWork } from '@/features/social/ShareWork';
import { VoiceCard } from '@/features/social/VoiceCard';
import { WorkDiscussion } from '@/features/social/WorkDiscussion';
import { JoinDialog } from '@/features/works/JoinDialog';
import { LikeHeart } from '@/features/works/LikeHeart';
import { useWorkMarks } from '@/features/works/marks';
import { alignClass } from '@/features/works/align';
import { WorkFrame } from '@/features/works/WorkFrame';
import { isPoetry } from '@/pages/reader/leafKind';
import { WorkMenu } from '@/features/works/WorkMenu';
import { PromoteButton } from '@/features/premium/PromoteButton';
import { useReadingReport } from '@/features/tracking/useReadingReport';
import { api, unwrap } from '@/shared/api/client';
import { ErrorState } from '@/shared/components/ErrorState';
import { Loader } from '@/shared/components/Loader';
import { coverImage } from '@/shared/lib/coverImage';
import { shareLink } from '@/shared/lib/shareLink';
import { workTitle } from '@/shared/seo/titles';
import { smooth } from '@/shared/lib/smooth';
import { type Edition, FEEDBACK, PUBLICATION_MODES } from '@/shared/lib/workDetails';
import { usePersisted } from '@/shared/lib/usePersisted';
import { RichPreview, RichText } from '@/shared/components/RichText';

/*
 * Reading a work. Likes and saves belong to the reader's account. Under the text is the discussion:
 * comments, replies and likes, and a reader can select lines to discuss them.
 */

/** Runs an action for a signed-in reader; a guest is asked to join instead. `why` finishes "Зареєструйся, щоб …". */
type Gate = (why: string, run: () => void) => void;

interface Fragment {
  text: string;
  x: number;
  y: number;
}

/** Room for the phone's own menu of a selection, which stands right above the words. */
const MENU = 56;
const HANDLES = 28;
/** The button's height with the gap under it, and the site's bar it must not go under. */
const ASK = 48;
const BAR = 56;

/** The lines selected in the text and where their button stands: its lower edge is at `y`. */
function selectedFragment(): Fragment | null {
  const selection = window.getSelection();
  const text = selection?.toString().trim() ?? '';
  if (!selection || text.length < 3 || !selection.rangeCount) return null;
  const range = selection.getRangeAt(0);
  const article = document.querySelector('.wk-prose');
  if (!article?.contains(range.startContainer)) return null;
  const box = range.getBoundingClientRect();
  const above = box.top - (matchMedia('(pointer: coarse)').matches ? MENU : 0);
  const below = box.bottom + HANDLES + ASK;
  // Over the words; under them when there is no room above; at the top when they fill the screen.
  const y = above >= BAR + ASK ? above : below < window.innerHeight - BAR ? below : BAR + ASK;
  return {
    text: text.slice(0, 500),
    x: Math.min(Math.max(box.left + box.width / 2, 110), window.innerWidth - 110),
    y,
  };
}

/** How far through the work's text the reader is, 0…1. */
function useProgress(active: boolean) {
  const [share, setShare] = useState(0);
  useEffect(() => {
    if (!active) return;
    const article = document.querySelector<HTMLElement>('.wk-prose');
    if (!article) return;
    const update = () => {
      const rect = article.getBoundingClientRect();
      const start = rect.top + window.scrollY;
      const end = rect.bottom + window.scrollY - window.innerHeight;
      const next =
        end <= start
          ? rect.bottom <= window.innerHeight
            ? 1
            : 0
          : Math.min(1, Math.max(0, (window.scrollY - start) / (end - start)));
      setShare((current) => (Math.abs(current - next) < 0.002 ? current : next));
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    const observer = new ResizeObserver(update);
    observer.observe(article);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      observer.disconnect();
      // The next work starts from zero, also one without a text of its own.
      setShare(0);
    };
  }, [active]);
  return share;
}

/** The text of a work with its heading, contents and discussion; `back` is where the way back leads. */
export function WorkReading({
  slug,
  back,
  backLabel = 'До каталогу',
}: {
  slug: string;
  back: string;
  backLabel?: string;
}) {
  const origin: unknown = useLocation().state;
  const navigate = useNavigate();
  const query = useQuery({
    queryKey: ['work', slug],
    queryFn: () => unwrap(api.GET('/api/v1/works/{slug}', { params: { path: { slug } } })),
  });
  const progress = useProgress(Boolean(query.data));
  useReadingReport(slug, '.wk-prose', Boolean(query.data));
  const [size, setSize] = usePersisted('escapism.reading-size', 1.15);
  const { liked, saved, loaded, toggleLike, toggleSave } = useWorkMarks(slug);
  const [copied, setCopied] = useState(false);
  const [burst, setBurst] = useState(false);
  const me = useMe().data;
  const guest = me === null;
  const [asking, setAsking] = useState<string | null>(null);
  // Lines the reader selected in the text, offered for discussion with a small button above them.
  const [fragment, setFragment] = useState<Fragment | null>(null);
  const picked = fragment !== null;
  const [quote, setQuote] = useState<string | null>(null);
  // Same query as the discussion below (shared cache): how many people already talk about this text.
  const discussion = useWorkDiscussion(slug, 'top');
  const talk = (discussion.data?.pages[0]?.items ?? []).reduce(
    (sum, post) => sum + 1 + post.reply_count,
    0,
  );
  useEffect(() => {
    if (!picked) return;
    // The button keeps to the words while the handles are dragged and the page is scrolled.
    const follow = () => {
      setFragment(selectedFragment());
    };
    document.addEventListener('selectionchange', follow);
    window.addEventListener('scroll', follow, { passive: true });
    return () => {
      document.removeEventListener('selectionchange', follow);
      window.removeEventListener('scroll', follow);
    };
  }, [picked]);
  const pick = () => {
    window.setTimeout(() => {
      setFragment(selectedFragment());
    }, 0);
  };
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
        back={{ to: back, label: backLabel }}
      />
    );
  const work = query.data;
  // The page came with its own count; a like made or taken back since then is added on top.
  const likes = work.like_count + (loaded ? Number(liked) - Number(work.liked) : 0);
  const date = new Intl.DateTimeFormat('uk-UA', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(work.published_at));

  const share = () => {
    const url = `${window.location.origin}/works/${work.slug}`;
    void shareLink(url, work.title).then((done) => {
      if (!done) return;
      setCopied(true);
      window.setTimeout(() => {
        setCopied(false);
      }, 1800);
    });
  };

  // A post's picture is its content, so it is shown whole instead of being cut to a cover.
  const photo = work.format === 'post' ? work.cover_url : null;
  const wanted = FEEDBACK.find((one) => one.id === work.feedback_wanted);
  return (
    <div
      className="wk"
      style={{ '--h': hue(work.title), '--size': `${String(size)}rem` } as CSSProperties}
    >
      <title>{workTitle(work)}</title>
      {/* In the body: an ancestor's transform (page-turn animation) would otherwise un-pin it from the viewport top. */}
      {createPortal(
        <div
          className="wk-progress"
          style={{ '--h': hue(work.title) } as CSSProperties}
          role="progressbar"
          aria-label="Прочитано"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
        >
          <span style={{ transform: `scaleX(${String(progress)})` }} />
        </div>,
        document.body,
      )}

      <div className="wk-top">
        <Link className="wk-back" to={back} preventScrollReset>
          <ArrowLeft aria-hidden="true" size={16} /> {backLabel}
        </Link>
        <WorkMenu work={work} onDeleted={() => navigate(back, { replace: true })} />
      </div>

      <header className={`wk-hero ${photo ? 'has-photo' : ''}`}>
        {photo ? null : (
          <span
            className={`feed-cover wk-cover ${work.cover_url ? 'has-picture' : ''}`}
            style={coverImage(work.cover_url)}
            aria-hidden="true"
          >
            <span>{work.title}</span>
          </span>
        )}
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
          <AuthorLine author={work.author} date={date} gate={gate} />
          {work.summary ? (
            <p className="wk-summary">
              <RichPreview text={work.summary} />
            </p>
          ) : null}
          {work.tags.length ? (
            <ul className="wk-tags">
              {work.tags.map((tag) => (
                <li key={tag}>#{tag}</li>
              ))}
            </ul>
          ) : null}
          {wanted ? <p className="wk-wanted">{wanted.tell}</p> : null}
        </div>
      </header>

      {photo ? (
        <img
          className="wk-photo"
          src={photo}
          alt={work.title}
          // The room for it is kept before it comes.
          style={
            work.cover_width && work.cover_height
              ? ({ '--wide': work.cover_width, '--high': work.cover_height } as CSSProperties)
              : undefined
          }
          fetchPriority="high"
        />
      ) : null}

      {work.format === 'book' ? <EditionFacts edition={work.edition} /> : null}

      <div className="wk-bar" role="toolbar" aria-label="Дії з твором">
        <button
          type="button"
          aria-pressed={liked}
          className={`wk-like ${liked ? 'is-on is-love' : ''}`}
          aria-label={`Подобається: ${String(likes)}`}
          title="Подобається"
          onClick={() => {
            gate('вподобати твір', () => {
              setBurst(!liked);
              toggleLike();
            });
          }}
        >
          <LikeHeart liked={liked} burst={burst} />
          {likes ? <span className="like-count">{likes}</span> : null}
        </button>
        <button
          type="button"
          aria-pressed={saved}
          className={saved ? 'is-on' : ''}
          onClick={() => {
            gate('зберегти твір на полицю', toggleSave);
          }}
        >
          <Bookmark aria-hidden="true" size={18} fill={saved ? 'currentColor' : 'none'} />
          <span>{saved ? 'На полиці' : 'Зберегти'}</span>
        </button>
        <a href="#discussion">
          <MessageCircle aria-hidden="true" size={18} />
          <span>{talk ? `Коментарі · ${String(talk)}` : 'Коментувати'}</span>
        </a>
        <button type="button" onClick={share}>
          {copied ? (
            <Check aria-hidden="true" size={18} />
          ) : (
            <Share2 aria-hidden="true" size={18} />
          )}
          <span>{copied ? 'Скопійовано' : 'Поділитися'}</span>
        </button>
        <ShareWork work={work}>
          <Send aria-hidden="true" size={18} />
          <span>Надіслати</span>
        </ShareWork>
        {me?.slug === work.author.slug ? null : (
          <ReportButton targetType="work" target={work.slug} label="Поскаржитись на твір">
            <Flag aria-hidden="true" size={18} />
            <span>Поскаржитись</span>
          </ReportButton>
        )}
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
          <Type className="wk-size-icon" aria-hidden="true" size={18} />
          <span className="wk-size-label" aria-hidden="true">
            Текст
          </span>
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

      {work.voice ? (
        <div className="wk-voice">
          <VoiceCard voice={work.voice} author={work.author.alias} />
        </div>
      ) : null}

      {work.chapters.length ? (
        <nav className="wk-toc" aria-label="Розділи твору">
          <h2>Зміст</h2>
          <ol>
            {work.chapters.map((chapter) => (
              <li key={chapter.id}>
                <Link
                  to={`/works/${work.slug}/chapters/${String(chapter.position)}`}
                  state={origin}
                >
                  <span className="wk-toc-no">{String(chapter.position).padStart(2, '0')}</span>
                  <span>{chapter.title || `Розділ ${String(chapter.position)}`}</span>
                  <small>{chapter.word_count} слів</small>
                </Link>
              </li>
            ))}
          </ol>
        </nav>
      ) : null}

      {work.body ? (
        // Selecting lines offers to discuss them; the text itself stays plain to read.
        // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
        <article
          className={`wk-prose ${isPoetry(work) ? 'is-verse' : ''} ${/^\s/.test(work.body) ? 'is-indented' : ''} ${alignClass(work.align, work.line_align)}`}
          onMouseUp={pick}
          onTouchEnd={pick}
          onKeyUp={pick}
        >
          <WorkFrame frame={work.frame}>
            <div className="wk-lines">
              <RichText text={work.body} compact />
            </div>
          </WorkFrame>
        </article>
      ) : null}

      <WorkEditorial slug={work.slug} body={work.body} book={work.format === 'book'} />

      <div className="wk-end" aria-hidden="true">
        <span>❦</span>
      </div>

      <aside className="wk-author">
        <Avatar name={work.author.alias} size="lg" appearance={work.author.appearance} />
        <div>
          <small>Автор твору</small>
          <Link to={`/authors/${work.author.slug}`}>
            <strong>
              {work.author.alias}
              <UserBadge appearance={work.author.appearance} />
            </strong>
          </Link>
        </div>
        <Follow slug={work.author.slug} gate={gate} />
        <OwnPromotion slug={work.author.slug} workId={work.id} />
      </aside>

      <WorkDiscussion
        slug={work.slug}
        guest={guest}
        gate={() => {
          setAsking('долучитися до обговорення');
        }}
        quote={quote}
        onClearQuote={() => {
          setQuote(null);
        }}
      />

      {fragment ? (
        <button
          type="button"
          className="sp-fragment-ask"
          style={{ left: fragment.x, top: fragment.y }}
          onMouseDown={(event) => {
            event.preventDefault();
          }}
          onClick={() => {
            gate('обговорити фрагмент', () => {
              setQuote(fragment.text);
              setFragment(null);
              window.getSelection()?.removeAllRanges();
              document.getElementById('discussion')?.scrollIntoView({ behavior: 'smooth' });
            });
          }}
        >
          <MessageCircle aria-hidden="true" size={15} /> Обговорити фрагмент
        </button>
      ) : null}

      <JoinDialog
        why={asking}
        onClose={() => {
          smooth(() => {
            setAsking(null);
          });
        }}
      />
    </div>
  );
}

function AuthorLine({
  author,
  date,
  gate,
}: {
  author: { alias: string; slug: string; appearance?: Record<string, string> };
  date: string;
  gate: Gate;
}) {
  const { alias, slug, appearance } = author;
  return (
    <p className="wk-byline">
      <Avatar name={alias} size="sm" appearance={appearance} first />
      <span>
        <Link to={`/authors/${slug}`}>
          {alias}
          <UserBadge appearance={appearance} />
        </Link>
        <small>{date}</small>
      </span>
      <Follow slug={slug} gate={gate} compact />
    </p>
  );
}

/** Under one's own work: have it shown to more readers. */
function OwnPromotion({ slug, workId }: { slug: string; workId: string }) {
  const me = useMe().data;
  if (me?.slug !== slug) return null;
  return (
    <PromoteButton target={{ work_id: workId }} className="sp-button is-quiet" label="Просунути" />
  );
}

function Follow({ slug, gate, compact }: { slug: string; gate: Gate; compact?: boolean }) {
  const me = useMe().data;
  const author = useQuery({
    queryKey: ['author', slug],
    queryFn: () => unwrap(api.GET('/api/v1/authors/{slug}', { params: { path: { slug } } })),
  });
  // Nobody follows themselves: on your own work there is nothing to follow.
  if (me?.slug === slug) return null;
  return (
    <FollowButton
      slug={slug}
      following={author.data?.following ?? false}
      compact={compact}
      onGuest={
        me
          ? undefined
          : () => {
              gate('дружити з автором', () => undefined);
            }
      }
    />
  );
}

/** The publisher, the ISBN and where to get the book; nothing when none of it is known. */
function EditionFacts({ edition }: { edition: Edition }) {
  const facts = [
    ['Видавництво', edition.publisher],
    ['Видання', edition.edition_info],
    ['ISBN', edition.isbn],
  ].filter(([, value]) => value);
  const links = [
    ['Придбати', edition.purchase_url],
    ['Читати', edition.reading_url],
  ].filter(([, address]) => address);
  if (edition.publication_mode === 'online' && !facts.length && !links.length) return null;
  return (
    <section className="wk-edition" aria-label="Видання">
      <p className="wk-edition-mode">
        {PUBLICATION_MODES.find((mode) => mode.id === edition.publication_mode)?.label}
      </p>
      {facts.length ? (
        <dl>
          {facts.map(([name, value]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {links.map(([name, address]) => (
        <a key={name} href={address} target="_blank" rel="noopener noreferrer nofollow">
          {name}
        </a>
      ))}
    </section>
  );
}
