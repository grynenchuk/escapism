import '@/features/social/social.css';

import { ArrowLeft, MessageCircle } from 'lucide-react';
import { useRef } from 'react';
import { Link, useNavigate, useParams } from 'react-router';

import { Composer } from '@/features/social/Composer';
import { PostItem } from '@/features/social/PostItem';
import { useThread } from '@/features/social/social';
import { ApiError } from '@/shared/api/errors';
import { ErrorState } from '@/shared/components/ErrorState';
import { Skeleton } from '@/shared/components/Loader';

/** A post with the posts it answers above it (joined by a line) and its replies below. */
export function ThreadPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const thread = useThread(id);
  const reply = useRef<HTMLDivElement>(null);

  const back = () => {
    if (window.history.length > 1) void navigate(-1);
    else void navigate('/reader');
  };

  const focusReply = () => {
    reply.current?.scrollIntoView({ block: 'center' });
    reply.current?.querySelector('textarea')?.focus();
  };

  return (
    <div className="sp-column">
      <div className="sp-head">
        <button type="button" className="sp-action" aria-label="Назад" onClick={back}>
          <ArrowLeft aria-hidden="true" size={20} />
        </button>
        <h1 className="sp-page-title" style={{ flex: 1, fontSize: '1.25rem' }}>
          Обговорення
        </h1>
      </div>

      {thread.isPending ? <Skeleton count={3} label="Завантажуємо обговорення…" /> : null}
      {thread.isError ? (
        thread.error instanceof ApiError && thread.error.status === 404 ? (
          <ErrorState
            title="Допис не знайдено"
            text="Можливо, його видалили."
            back={{ to: '/reader', label: 'До стрічки' }}
          />
        ) : (
          <ErrorState title="Обговорення не відкрилось" onRetry={() => void thread.refetch()} />
        )
      ) : null}

      {thread.data ? (
        <>
          <title>{`${thread.data.post.author.alias}: ${thread.data.post.body.slice(0, 40)} · Escapism`}</title>
          {thread.data.ancestors.map((post) => (
            <PostItem key={post.id} post={post} threadDown />
          ))}
          <PostItem post={thread.data.post} focus onReply={focusReply} />
          <div ref={reply}>
            <Composer parentId={thread.data.post.id} replyTo={thread.data.post.author.alias} />
          </div>
          {thread.data.replies.length ? (
            <>
              <p className="sp-section-label">Відповіді · {thread.data.replies.length}</p>
              {thread.data.replies.map((post) => (
                <PostItem key={post.id} post={post} />
              ))}
            </>
          ) : (
            <div className="sp-empty">
              <MessageCircle aria-hidden="true" size={36} />
              <p>Відповідей ще немає. Почни розмову першим.</p>
            </div>
          )}
          <p className="sp-section-label">
            <Link to="/reader">← До стрічки</Link>
          </p>
        </>
      ) : null}
    </div>
  );
}
