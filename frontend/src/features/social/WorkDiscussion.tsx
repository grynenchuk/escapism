import { MessageCircle } from 'lucide-react';
import { useState } from 'react';

import { Composer } from './Composer';
import { PostItem } from './PostItem';
import { type Post, useThread, useWorkDiscussion } from './social';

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
  const [open, setOpen] = useState(false);
  const [answering, setAnswering] = useState(false);
  const thread = useThread(open ? post.id : '');
  const reply = () => {
    if (guest) {
      gate();
      return;
    }
    setOpen(true);
    setAnswering(!readOnly);
  };
  return (
    <>
      <PostItem
        post={post}
        showSubject={showSubject}
        inSpace={inSpace}
        threadDown={open && Boolean(thread.data?.replies.length)}
        onReply={reply}
      />
      {post.reply_count && !open ? (
        <button
          type="button"
          className="sp-replies-toggle"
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
          {thread.isPending && post.reply_count ? (
            <p className="sp-section-label">Завантажуємо…</p>
          ) : null}
          {thread.data?.replies.map((item) => (
            <PostItem key={item.id} post={item} onReply={reply} inSpace={inSpace} />
          ))}
          {answering ? (
            <Composer
              parentId={post.id}
              replyTo={post.author.alias}
              long={long}
              onDone={() => {
                setAnswering(false);
              }}
            />
          ) : null}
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
  const [sort, setSort] = useState<'top' | 'new'>('top');
  const query = useWorkDiscussion(slug, sort);
  const posts = query.data?.pages.flatMap((page) => page.items) ?? [];
  const total = posts.reduce((sum, post) => sum + 1 + post.reply_count, 0);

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
      {query.data && !posts.length ? (
        <div className="sp-empty">
          <MessageCircle aria-hidden="true" size={36} />
          <p>
            Тут ще ніхто не говорив про цей текст. Виділи рядок, який зачепив, — і почни розмову.
          </p>
        </div>
      ) : null}
      {posts.map((post) => (
        <ThreadItem key={post.id} post={post} guest={guest} gate={gate} />
      ))}
      {query.hasNextPage ? (
        <div className="sp-more">
          <button
            type="button"
            className="sp-button is-quiet"
            onClick={() => void query.fetchNextPage()}
          >
            Показати ще
          </button>
        </div>
      ) : null}
    </section>
  );
}
