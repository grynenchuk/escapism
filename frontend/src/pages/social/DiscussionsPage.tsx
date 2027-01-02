import '@/features/social/social.css';
import './discussions.css';

import {
  BookOpen,
  Hash,
  Highlighter,
  MessageCircle,
  MessagesSquare,
  PenLine,
  Plus,
  SearchX,
  Sparkles,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';

import { touchScreen } from '@/shared/lib/touch';
import { useMe } from '@/features/auth/session';
import { Composer } from '@/features/social/Composer';
import { useWeekAuthor } from '@/features/auction/api';
import { usePromoted } from '@/features/premium/api';
import { PromotedShelf } from '@/features/premium/PromotedShelf';
import { FeedList } from '@/features/social/FeedList';
import {
  type DiscussionSubject,
  type DiscussionView,
  useDiscussions,
  usePrefetchDiscussions,
} from '@/features/social/social';
import { Late } from '@/shared/components/Late';
import { Masthead } from '@/shared/components/Masthead';
import { SearchField } from '@/shared/components/SearchField';
import { searchTerm } from '@/shared/lib/search';
import { usePersisted } from '@/shared/lib/usePersisted';

type Kind = 'all' | DiscussionSubject;

const VIEWS: { id: DiscussionView; label: string; Icon: typeof Hash }[] = [
  { id: 'new', label: 'Нове', Icon: Sparkles },
  { id: 'trending', label: 'Популярне', Icon: TrendingUp },
  { id: 'friends', label: 'Друзі', Icon: Users },
  { id: 'mine', label: 'Мої', Icon: MessageCircle },
];

const KINDS: { id: Kind; label: string }[] = [
  { id: 'all', label: 'Усе' },
  { id: 'works', label: 'Про твори' },
  { id: 'topics', label: 'Теми' },
];

/** A visitor has neither friends nor conversations of their own. */
const PERSONAL: DiscussionView[] = ['friends', 'mine'];

const viewOf = (id: string | null) => VIEWS.find((one) => one.id === id)?.id;

const about = (kind: Kind) => (kind === 'all' ? undefined : kind);

/**
 * Whose conversations and about what. The pressed tab is kept here as well as in the address: the
 * address changes together with the list, and the tab should answer the tap at once.
 */
function Choice({
  view,
  kind,
  guest,
  searching,
  onPick,
}: {
  view: DiscussionView;
  guest: boolean;
  /** A search looks everywhere, so whose conversations is not asked. */
  searching: boolean;
  kind: Kind;
  onPick: (view: DiscussionView, kind: Kind) => void;
}) {
  const [picked, setPicked] = useState({ view, kind });
  const [settled, setSettled] = useState({ view, kind });
  if (settled.view !== view || settled.kind !== kind) {
    setSettled({ view, kind });
    setPicked({ view, kind });
  }
  const prefetch = usePrefetchDiscussions();
  const choice = (next: { view: DiscussionView; kind: Kind }) => {
    const soon = () => {
      prefetch({ view: next.view, about: about(next.kind) });
    };
    return {
      type: 'button' as const,
      onPointerEnter: soon,
      onFocus: soon,
      onClick: () => {
        setPicked(next);
        onPick(next.view, next.kind);
      },
    };
  };
  return (
    <>
      {searching ? null : (
        <div className="dp-filter" role="group" aria-label="Які розмови показати">
          {VIEWS.filter(({ id }) => !guest || !PERSONAL.includes(id)).map(({ id, label, Icon }) => (
            <button
              key={id}
              aria-pressed={picked.view === id}
              {...choice({ view: id, kind: picked.kind })}
            >
              <Icon aria-hidden="true" size={16} />
              {label}
            </button>
          ))}
        </div>
      )}
      <div className="dp-kinds" role="group" aria-label="Про що розмови">
        {KINDS.map(({ id, label }) => (
          <button
            key={id}
            aria-pressed={picked.kind === id}
            {...choice({ view: picked.view, kind: id })}
          >
            {label}
          </button>
        ))}
      </div>
    </>
  );
}

/**
 * Literary discussions in one place, under works and about literature itself: what is new, what gathers
 * attention, what friends take part in and one's own. Every entry leads to its work or its thread.
 *
 * The state lives in the address (`?new=1` opens the composer, `?view=`, `?kind=` and `?q=` choose), so the
 * "Писати" menu, the back button and shared links all land on the same view. Without a view in the address
 * the page opens on the one the reader looked at last.
 */
export function DiscussionsPage() {
  const me = useMe().data;
  const [params, setParams] = useSearchParams();
  const tag = params.get('tag') ?? '';
  const opening = params.get('new') === '1' && Boolean(me);
  const kindParam = params.get('kind');
  const kind: Kind = kindParam === 'works' || kindParam === 'topics' ? kindParam : 'all';
  const [last, setLast] = usePersisted<DiscussionView>('discussions-view', 'new');
  const wanted = viewOf(params.get('view')) ?? viewOf(last) ?? 'new';
  const guest = me === null;
  const view = guest && PERSONAL.includes(wanted) ? 'new' : wanted;
  const [term, setTerm] = useState(() => params.get('q') ?? '');
  const q = tag ? '' : (params.get('q') ?? '');
  const discussions = useDiscussions(tag ? { tag } : { q, view, about: about(kind) });
  const promoted = [usePromoted(), useWeekAuthor()];
  const promotedKnown = promoted.every((one) => !one.isPending);
  const composer = useRef<HTMLElement>(null);
  const panel = useRef<HTMLElement>(null);

  const update = (change: (next: URLSearchParams) => void) => {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        change(next);
        return next;
      },
      { replace: true, preventScrollReset: true },
    );
  };
  // Search as you type, after a short pause, so each keystroke is not a request.
  useEffect(() => {
    const next = searchTerm(term);
    if (next === q || tag) return;
    const timer = window.setTimeout(() => {
      setParams(
        (current) => {
          const found = new URLSearchParams(current);
          if (next) found.set('q', next);
          else found.delete('q');
          return found;
        },
        { replace: true, preventScrollReset: true },
      );
    }, 350);
    return () => {
      window.clearTimeout(timer);
    };
  }, [term, q, tag, setParams]);
  const setOpening = (open: boolean) => {
    update((next) => {
      if (open) next.set('new', '1');
      else next.delete('new');
    });
  };

  // Opening from the aside or the "Писати" menu brings the field into view and focuses the topic.
  useEffect(() => {
    if (!opening) return;
    const field = composer.current;
    field?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    // On a phone the keyboard waits for a tap on the field.
    if (!touchScreen())
      field?.querySelector<HTMLInputElement>('.sp-composer-topic')?.focus({ preventScroll: true });
  }, [opening]);

  const pick = (nextView: DiscussionView, nextKind: Kind) => {
    setLast(nextView);
    update((next) => {
      next.set('view', nextView);
      if (nextKind === 'all') next.delete('kind');
      else next.set('kind', nextKind);
    });
    // Deep in one list, the next one starts from its beginning.
    const top = panel.current;
    if (top && top.getBoundingClientRect().top < 0) top.scrollIntoView({ block: 'start' });
  };

  const empty = tag ? (
    <div className="sp-empty">
      <Hash aria-hidden="true" size={40} />
      <strong>Дописів із цією міткою не видно</strong>
    </div>
  ) : q ? (
    <div className="sp-empty">
      <SearchX aria-hidden="true" size={40} />
      <strong>За запитом «{q}» розмов немає</strong>
      <p>Спробуй інше слово: шукаємо в темах, текстах, назвах творів та іменах.</p>
      <button
        type="button"
        className="sp-button is-quiet"
        onClick={() => {
          setTerm('');
        }}
      >
        <X aria-hidden="true" size={16} /> Очистити пошук
      </button>
    </div>
  ) : view === 'mine' ? (
    <div className="sp-empty">
      <MessageCircle aria-hidden="true" size={40} />
      <strong>Твоїх розмов ще немає</strong>
      <p>Тут збираються теми, які ти відкриваєш, і розмови, де ти відповідаєш.</p>
      <button
        type="button"
        className="sp-button is-quiet"
        onClick={() => {
          pick('new', kind);
        }}
      >
        <Sparkles aria-hidden="true" size={16} /> Переглянути нове
      </button>
    </div>
  ) : view === 'friends' ? (
    <div className="sp-empty">
      <Users aria-hidden="true" size={40} />
      <strong>Від друзів поки тихо</strong>
      <p>
        Тут з’являються розмови, які почали, вподобали чи прокоментували люди, з якими ти дружиш.
      </p>
      <button
        type="button"
        className="sp-button is-quiet"
        onClick={() => {
          pick('trending', kind);
        }}
      >
        <TrendingUp aria-hidden="true" size={16} /> Переглянути популярне
      </button>
    </div>
  ) : (
    <div className="sp-empty">
      <MessagesSquare aria-hidden="true" size={40} />
      <strong>
        {view === 'trending'
          ? 'Останнім часом тихо'
          : kind === 'topics'
            ? 'Тем ще немає'
            : 'Розмови ще попереду'}
      </strong>
      <p>
        {kind === 'topics'
          ? 'Запропонуй тему — про жанр, явище чи книжку, що не відпускає.'
          : 'Відкрий твір, виділи рядки, які зачепили, і почни розмову.'}
      </p>
      {kind === 'topics' ? (
        <button
          type="button"
          className="sp-button is-quiet"
          onClick={() => {
            setOpening(true);
          }}
        >
          <Plus aria-hidden="true" size={16} /> Нова тема
        </button>
      ) : (
        <Link to="/read" className="sp-button is-quiet">
          <BookOpen aria-hidden="true" size={16} /> До каталогу
        </Link>
      )}
    </div>
  );

  const newTopic = me ? (
    <button
      type="button"
      className="sp-button dp-new"
      aria-expanded={opening}
      onClick={() => {
        setOpening(!opening);
      }}
    >
      {opening ? <X aria-hidden="true" size={16} /> : <Plus aria-hidden="true" size={16} />}
      {opening ? 'Скасувати' : 'Нова тема'}
    </button>
  ) : (
    <Link to="/sign-in" className="sp-button dp-new">
      <Plus aria-hidden="true" size={16} /> Нова тема
    </Link>
  );

  return (
    <div className="dp-page">
      <title>Обговорення · Escapism</title>
      <div className="dp-layout">
        <div className="dp-head">
          <Masthead
            kicker="Літературні розмови"
            title="Обговорення"
            lead={
              <>
                Розмови з-під творів і теми про літературу загалом.
                <span className="dp-lead-hint">
                  {' '}
                  Щоб обговорити конкретний текст, відкрий його в <Link to="/read">каталозі</Link> і
                  виділи рядки, які зачепили.
                </span>
              </>
            }
            actions={newTopic}
          />
        </div>

        <div className="dp-main">
          {opening ? (
            <section ref={composer} className="dp-compose" aria-labelledby="dp-compose-title">
              <header className="dp-compose-head">
                <h2 id="dp-compose-title">
                  <Hash aria-hidden="true" size={16} /> Нова тема
                </h2>
                <button
                  type="button"
                  className="dp-icon-button"
                  aria-label="Закрити"
                  onClick={() => {
                    setOpening(false);
                  }}
                >
                  <X aria-hidden="true" size={18} />
                </button>
              </header>
              <p className="dp-compose-note">
                Тема — це розмова про літературу загалом: явище, жанр, питання до читачів.
              </p>
              <Composer
                withTopic
                submitLabel="Відкрити тему"
                placeholder="Про що хочеш поговорити? Сформулюй думку чи запитання."
                onDone={() => {
                  // One's own new topic is found among the newest.
                  update((next) => {
                    next.delete('new');
                    next.delete('kind');
                    next.delete('tag');
                    next.delete('q');
                    next.set('view', 'new');
                  });
                  setTerm('');
                }}
              />
            </section>
          ) : null}

          <section ref={panel} className="dp-panel" aria-label="Розмови">
            {tag ? (
              <p className="dp-tag">
                <strong>#{tag}</strong> <Link to="/discussions?view=new">Усі розмови</Link>
              </p>
            ) : null}
            {tag ? null : (
              <>
                <form
                  className="dp-search"
                  role="search"
                  onSubmit={(event) => {
                    event.preventDefault();
                    (document.activeElement as HTMLElement | null)?.blur();
                  }}
                >
                  <SearchField
                    label="Пошук в обговореннях"
                    placeholder="Тема, твір чи ім’я…"
                    value={term}
                    onChange={setTerm}
                  />
                </form>
                <Choice view={view} kind={kind} guest={guest} searching={q !== ''} onPick={pick} />
              </>
            )}

            {/* Comes with the list, over its first lines; the list does not wait for it. */}
            {tag || q || discussions.isPending ? null : (
              <Late ready={promotedKnown}>
                <PromotedShelf />
              </Late>
            )}

            <div className="dp-feed" aria-busy={discussions.isPlaceholderData}>
              <FeedList query={discussions} empty={empty} />
            </div>
          </section>
        </div>

        <aside className="dp-aside" aria-label="Як долучитися">
          <section className="dp-card">
            <h2 className="dp-card-title">Обговорити текст</h2>
            <ol className="dp-steps">
              <li>
                <BookOpen aria-hidden="true" size={16} />
                <span>Відкрий твір у каталозі</span>
              </li>
              <li>
                <Highlighter aria-hidden="true" size={16} />
                <span>Виділи рядки, які зачепили</span>
              </li>
              <li>
                <PenLine aria-hidden="true" size={16} />
                <span>Поділися враженням чи запитанням</span>
              </li>
            </ol>
            <Link to="/read" className="sp-button is-quiet dp-card-action">
              До каталогу
            </Link>
          </section>
          <section className="dp-card">
            <h2 className="dp-card-title">Тема про літературу</h2>
            <p className="dp-card-text">
              Не про один твір, а про жанр, явище чи питання до інших читачів.
            </p>
            {me ? (
              <button
                type="button"
                className="sp-button is-quiet dp-card-action"
                onClick={() => {
                  setOpening(true);
                }}
              >
                <Plus aria-hidden="true" size={16} /> Відкрити тему
              </button>
            ) : (
              <Link to="/sign-in" className="sp-button is-quiet dp-card-action">
                Увійти, щоб відкрити тему
              </Link>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
