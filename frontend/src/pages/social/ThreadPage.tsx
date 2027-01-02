import '@/features/social/social.css';

import { ArrowLeft, MessageCircle } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link, NavigationType, useLocation, useNavigationType, useParams } from 'react-router';

import { useBack } from '@/shared/lib/useBack';

import { Composer } from '@/features/social/Composer';
import { PostItem } from '@/features/social/PostItem';
import { PendingPosts } from '@/features/social/PendingPosts';
import { usePendingPosts, useThread } from '@/features/social/social';
import { ApiError } from '@/shared/api/errors';
import { ErrorState } from '@/shared/components/ErrorState';
import { Skeleton } from '@/shared/components/Loader';
import { plain } from '@/shared/lib/rich';

/** A post with the posts it answers above it (joined by a line) and its replies below. */
export function ThreadPage() {
  const { id = '' } = useParams();
  const thread = useThread(id);
  const pending = usePendingPosts({ parent: id });
  // The post itself may be known from a list while its answers are still on their way.
  const waiting = thread.isPlaceholderData && thread.data.post.reply_count > 0;
  const known = waiting ? thread.data.post.reply_count : (thread.data?.replies.length ?? 0);
  const answers = known + pending.length;
  const reply = useRef<HTMLDivElement>(null);

  const back = useBack('/discussions');

  // As in Threads, an opened reply arrives at the top with what it answers above it. Going back
  // keeps the place the person was at, which ScrollRestoration puts back.
  const focused = useRef<HTMLDivElement>(null);
  const arrived = useNavigationType() !== NavigationType.Pop;
  const { key: visit, state } = useLocation() as {
    key: string;
    state: { marked?: boolean } | null;
  };
  const opened = thread.data?.ancestors.length ? thread.data.post.id : null;
  useEffect(() => {
    if (opened && arrived) focused.current?.scrollIntoView({ block: 'start' });
  }, [opened, arrived, visit]);

  const focusReply = () => {
    reply.current?.scrollIntoView({ block: 'center' });
    reply.current?.querySelector('textarea')?.focus();
  };

  return (
    <div className="sp-column">
      <div className="sp-head">
        <button
          type="button"
          className="sp-action"
          aria-label="Назад"
          onClick={() => {
            back();
          }}
        >
          <ArrowLeft aria-hidden="true" size={20} />
        </button>
        <h1 className="sp-page-title" style={{ flex: 1, fontSize: '1.25rem' }}>
          Обговорення
        </h1>
      </div>

      {thread.isPending ? (
        <Skeleton variant="post" count={3} label="Завантажуємо обговорення…" />
      ) : null}
      {thread.isError ? (
        thread.error instanceof ApiError && thread.error.status === 404 ? (
          <ErrorState
            title="Коментар не знайдено"
            text="Можливо, його видалили."
            back={{ to: '/discussions', label: 'До обговорень' }}
          />
        ) : (
          <ErrorState title="Обговорення не відкрилось" onRetry={() => void thread.refetch()} />
        )
      ) : null}

      {thread.data ? (
        <>
          <title>{`${thread.data.post.author.alias}: ${plain(thread.data.post.body).slice(0, 40)} · Escapism`}</title>
          {thread.data.ancestors.map((post, index) => (
            <PostItem key={post.id} post={post} threadDown showSubject={index === 0} openOnTap />
          ))}
          <div
            key={visit}
            ref={focused}
            className={`sp-focused ${arrived && state?.marked ? 'is-marked' : ''}`}
          >
            <PostItem
              post={thread.data.post}
              focus
              showSubject={!thread.data.ancestors.length}
              onReply={focusReply}
            />
          </div>
          <div ref={reply}>
            <Composer
              parentId={thread.data.post.id}
              replyTo={thread.data.post.author.alias}
              long={Boolean(thread.data.post.community ?? thread.data.post.event)}
            />
          </div>
          {answers ? (
            <>
              <p className="sp-section-label">Відповіді · {answers}</p>
              {waiting ? (
                <Skeleton variant="post" count={2} label="Завантажуємо відповіді…" />
              ) : null}
              {thread.data.replies.map((post) => (
                <PostItem key={post.id} post={post} openOnTap />
              ))}
              <PendingPosts posts={pending} />
            </>
          ) : (
            <div className="sp-empty">
              <MessageCircle aria-hidden="true" size={36} />
              <p>Відповідей ще немає. Почни розмову першим.</p>
            </div>
          )}
          <p className="sp-section-label">
            {thread.data.post.work ? (
              <Link to={`/works/${thread.data.post.work.slug}#discussion`}>
                ← До твору «{thread.data.post.work.title}»
              </Link>
            ) : (
              <Link to="/discussions">← До обговорень</Link>
            )}
          </p>
        </>
      ) : null}
    </div>
  );
}
