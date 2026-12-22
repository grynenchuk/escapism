import '@/features/social/social.css';
import './discussions.css';

import { BookOpen, Hash, Highlighter, MessagesSquare, PenLine, Plus, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link, useSearchParams } from 'react-router';

import { useMe } from '@/features/auth/session';
import { Composer } from '@/features/social/Composer';
import { PromotedShelf } from '@/features/premium/PromotedShelf';
import { FeedList } from '@/features/social/FeedList';
import { type Post, useDiscussions } from '@/features/social/social';
import { Masthead } from '@/shared/components/Masthead';

type Kind = 'all' | 'works' | 'topics';

const KINDS: { id: Kind; label: string; Icon: typeof Hash }[] = [
  { id: 'all', label: 'Усі', Icon: MessagesSquare },
  { id: 'works', label: 'Про твори', Icon: BookOpen },
  { id: 'topics', label: 'Теми', Icon: Hash },
];

const MATCH: Record<Kind, ((post: Post) => boolean) | undefined> = {
  all: undefined,
  works: (post) => Boolean(post.work),
  topics: (post) => !post.work,
};

/**
 * Literary discussions in one place: the newest conversations under works, and topics people opened
 * about literature itself. Every entry leads to its work or its thread.
 *
 * The state lives in the address (`?new=1` opens the composer, `?kind=` filters), so the "Писати"
 * menu, the back button and shared links all land on the same view.
 */
export function DiscussionsPage() {
  const me = useMe().data;
  const [params, setParams] = useSearchParams();
  const tag = params.get('tag') ?? '';
  const discussions = useDiscussions(tag);
  const opening = params.get('new') === '1' && Boolean(me);
  const kindParam = params.get('kind');
  const kind: Kind = kindParam === 'works' || kindParam === 'topics' ? kindParam : 'all';
  const composer = useRef<HTMLElement>(null);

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
  const setOpening = (open: boolean) => {
    update((next) => {
      if (open) next.set('new', '1');
      else next.delete('new');
    });
  };

  // Opening from the aside or the "Писати" menu brings the field into view and focuses the topic.
  useEffect(() => {
    if (!opening) return;
    const panel = composer.current;
    panel?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    panel?.querySelector<HTMLInputElement>('.sp-composer-topic')?.focus({ preventScroll: true });
  }, [opening]);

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
                  setOpening(false);
                }}
              />
            </section>
          ) : null}

          <section className="dp-panel" aria-label="Розмови">
            {tag ? (
              <p className="dp-tag">
                <strong>#{tag}</strong> <Link to="/discussions">Усі розмови</Link>
              </p>
            ) : null}
            <div className="dp-filter" role="group" aria-label="Показати" hidden={Boolean(tag)}>
              {KINDS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={kind === item.id}
                  onClick={() => {
                    update((next) => {
                      if (item.id === 'all') next.delete('kind');
                      else next.set('kind', item.id);
                    });
                  }}
                >
                  <item.Icon aria-hidden="true" size={16} />
                  {item.label}
                </button>
              ))}
            </div>

            {tag ? null : <PromotedShelf />}

            <div className="dp-feed">
              <FeedList
                query={discussions}
                filter={tag ? undefined : MATCH[kind]}
                empty={
                  tag ? (
                    <div className="sp-empty">
                      <Hash aria-hidden="true" size={40} />
                      <strong>Дописів із цією міткою не видно</strong>
                    </div>
                  ) : kind === 'all' ? (
                    <div className="sp-empty">
                      <MessagesSquare aria-hidden="true" size={40} />
                      <strong>Розмови ще попереду</strong>
                      <p>
                        Обери твір у каталозі й залиш перше враження — або відкрий тему про
                        літературу.
                      </p>
                      <Link to="/read" className="sp-button is-quiet">
                        <BookOpen aria-hidden="true" size={16} /> До каталогу
                      </Link>
                    </div>
                  ) : (
                    <div className="sp-empty">
                      <MessagesSquare aria-hidden="true" size={40} />
                      <strong>{kind === 'works' ? 'Про твори ще мовчать' : 'Тем ще немає'}</strong>
                      <p>
                        {kind === 'works'
                          ? 'Відкрий твір, виділи рядки, які зачепили, і почни розмову.'
                          : 'Запропонуй першу тему — про жанр, явище чи книжку, що не відпускає.'}
                      </p>
                      {kind === 'works' ? (
                        <Link to="/read" className="sp-button is-quiet">
                          <BookOpen aria-hidden="true" size={16} /> До каталогу
                        </Link>
                      ) : me ? (
                        <button
                          type="button"
                          className="sp-button is-quiet"
                          onClick={() => {
                            setOpening(true);
                          }}
                        >
                          <Plus aria-hidden="true" size={16} /> Нова тема
                        </button>
                      ) : null}
                    </div>
                  )
                }
              />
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
