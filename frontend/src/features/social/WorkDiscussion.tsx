import { MessageCircle } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';

import { useMe } from '@/features/auth/session';

import { Composer } from './Composer';
import { PendingPosts } from './PendingPosts';
import { PostItem } from './PostItem';
import {
  type Post,
  usePendingPosts,
  usePrefetchThread,
  useThread,
  useWorkDiscussion,
} from './social';
import { MoreOnScroll } from '@/shared/components/MoreOnScroll';

/**
 * One comment with its thread folded under it, as in Threads: open the replies in place, answer in
 * place. Used under a work and in the discussions list (there with the work it is about).
 */
export function ThreadItem({
  post,
  guest,
  gate,
  showSubject = false,
  inSpace = false,
  readOnly = false,
}: {
  post: Post;
  guest: boolean;
  gate: () => void;
  showSubject?: boolean;
  inSpace?: boolean;
  /** The viewer may read but not answer: replies unfold without a field. */
  readOnly?: boolean;
}) {
  const long = Boolean(post.community ?? post.event);
  const me = useMe().data;
  const [open, setOpen] = useState(false);
  // Whom the field under the thread answers; null while there is no field.
  const [answering, setAnswering] = useState<Post['author'] | null>(null);
  const thread = useThread(open ? post.id : '');
  const prefetch = usePrefetchThread();
  const soon = () => {
    prefetch(post.id);
  };
  const pending = usePendingPosts({ parent: post.id });
  const reply = (to: Post) => {
    if (guest) {
      gate();
      return;
    }
    // A second tap on the same comment button folds the thread back.
    if (open && to.id === post.id && (readOnly || answering?.slug === to.author.slug)) {
      setOpen(false);
      setAnswering(null);
      return;
    }
    setOpen(true);
    setAnswering(readOnly ? null : to.author);
  };
  return (
    <>
      <PostItem
        post={post}
        showSubject={showSubject}
        inSpace={inSpace}
        threadDown={open && Boolean(thread.data?.replies.length)}
        onReply={() => {
          reply(post);
        }}
      />
      {post.reply_count && !open ? (
        <button
          type="button"
          className="sp-replies-toggle"
          // The answers are asked for as soon as the button is pointed at, touched or focused.
          onPointerEnter={soon}
          onTouchStart={soon}
          onFocus={soon}
          onClick={() => {
            setOpen(true);
          }}
        >
          {post.reply_count === 1
            ? 'Показати відповідь'
            : `Показати відповіді · ${String(post.reply_count)}`}
        </button>
      ) : null}
      {open ? (
        <div className="sp-replies">
          {(thread.isPending || thread.isPlaceholderData) && post.reply_count ? (
            <p className="sp-section-label">Завантажуємо…</p>
          ) : null}
          {thread.isError ? (
            <p className="sp-section-label">
              Відповіді не завантажились.{' '}
              <button
                type="button"
                className="sp-button is-quiet"
                onClick={() => void thread.refetch()}
              >
                Спробувати ще
              </button>
            </p>
          ) : null}
          {thread.data?.replies.map((item) => (
            <PostItem
              key={item.id}
              post={item}
              inSpace={inSpace}
              onReply={() => {
                reply(item);
              }}
            />
          ))}
          <PendingPosts posts={pending} />
          {answering ? (
            <Composer
              key={answering.slug}
              parentId={post.id}
              replyTo={answering.alias}
              // The answer joins this thread, so another person in it is named in the text.
              initialText={
                [post.author.slug, me?.slug].includes(answering.slug) ? '' : `@${answering.slug} `
              }
              // Opened by a tap on «Відповісти»: the field is where the person is heading.
              // eslint-disable-next-line jsx-a11y/no-autofocus
              autoFocus
              long={long}
              onDone={() => {
                setAnswering(null);
              }}
            />
          ) : null}
          <Link to={`/posts/${post.id}`} className="sp-replies-open">
            Відкрити всю розмову
          </Link>
        </div>
      ) : pending.length ? (
        <div className="sp-replies">
          <PendingPosts posts={pending} />
        </div>
      ) : null}
    </>
  );
}

/**
 * Comments on a work, Threads-like: each comment with its replies folded under it, best or newest first.
 * A comment may quote the lines it is about; the reading page fills `quote` from the reader's selection.
 */
export function WorkDiscussion({
  slug,
  guest,
  gate,
  quote,
  onClearQuote,
}: {
  slug: string;
  guest: boolean;
  /** Asks a guest to join instead of acting. */
  gate: () => void;
  quote: string | null;
  onClearQuote: () => void;
}) {
  // Newest first: what one writes in the field on top appears right under it.
  const [sort, setSort] = useState<'top' | 'new'>('new');
  const query = useWorkDiscussion(slug, sort);
  const posts = query.data?.pages.flatMap((page) => page.items) ?? [];
  const pending = usePendingPosts({ work: slug });
  // Counted by the server: neither the order nor how much of the list is loaded changes it.
  const total = (query.data?.pages[0]?.total ?? 0) + pending.length;

  return (
    <section id="discussion" className="wk-discussion" aria-labelledby="talk-title">
      <header className="sp-head">
        <h2 id="talk-title" className="sp-page-title">
          Обговорення {total ? <small>{total}</small> : null}
        </h2>
        <div className="sp-tabs wk-discussion-sort" role="tablist" aria-label="Порядок">
          <button
            type="button"
            role="tab"
            aria-selected={sort === 'top'}
            onClick={() => {
              setSort('top');
            }}
          >
            Найкращі
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={sort === 'new'}
            onClick={() => {
              setSort('new');
            }}
          >
            Нові
          </button>
        </div>
      </header>

      {guest ? (
        <button type="button" className="sp-button is-quiet wk-discussion-join" onClick={gate}>
          <MessageCircle aria-hidden="true" size={16} /> Увійди, щоб поділитися враженням
        </button>
      ) : (
        <Composer
          workSlug={slug}
          quote={quote}
          onClearQuote={onClearQuote}
          placeholder={
            quote
              ? 'Що ти бачиш у цих рядках?'
              : 'Твоє враження, тлумачення чи запитання до тексту…'
          }
        />
      )}

      {query.isPending ? <p className="sp-section-label">Завантажуємо обговорення…</p> : null}
      {query.isError ? (
        <p className="sp-empty">
          Обговорення не завантажилось.{' '}
          <button type="button" className="sp-button is-quiet" onClick={() => void query.refetch()}>
            Спробувати ще
          </button>
        </p>
      ) : null}
      {query.data && !total && !posts.length ? (
        <div className="sp-empty">
          <MessageCircle aria-hidden="true" size={36} />
          <p>
            Тут ще ніхто не говорив про цей текст. Виділи рядок, який зачепив, — і почни розмову.
          </p>
        </div>
      ) : null}
      <PendingPosts posts={pending.toReversed()} />
      {posts.map((post) => (
        <ThreadItem key={post.id} post={post} guest={guest} gate={gate} />
      ))}
      {query.hasNextPage && !query.isPlaceholderData ? (
        <MoreOnScroll
          busy={query.isFetchingNextPage}
          failed={query.isFetchNextPageError}
          onMore={query.fetchNextPage}
        />
      ) : null}
    </section>
  );
}
