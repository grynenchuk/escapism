import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Reply, Send, Trash2, X } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import { useMe } from '@/features/auth/session';
import { UserBadge } from '@/features/economy/Cosmetics';
import { Avatar } from '@/features/shell/AppShell';
import { since } from '@/features/social/social';
import { api, unwrap } from '@/shared/api/client';
import { RichText } from '@/shared/components/RichText';

import { type StoryComment, threadsOf } from './threads';

/** Whom the next comment answers. */
export interface Answering {
  slug: string;
  alias: string;
}

const MOST = 500;
/** As long as the panel takes to fold in the styles, and a little over. */
const FOLDS = 450;
/** A slow answer of the server does not hold the panel back longer than this. */
const PATIENCE = 400;

/** What people said of a story: each thought with the answers to it gathered under it. */
export function Comments({
  storyId,
  open,
  sent,
  onReply,
  onClose,
}: {
  storyId: string;
  open: boolean;
  /** The comment just written here: it is brought into view. */
  sent: string;
  onReply: (to: Answering) => void;
  onClose: () => void;
}) {
  const client = useQueryClient();
  const me = useMe().data?.slug;
  const list = useRef<HTMLUListElement>(null);
  // Folding takes a moment: the panel stays on the page until it is over.
  const [present, setPresent] = useState(open);
  if (open && !present) setPresent(true);
  useEffect(() => {
    if (open || !present) return;
    const timer = window.setTimeout(() => {
      setPresent(false);
    }, FOLDS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [open, present]);
  const comments = useQuery({
    enabled: present,
    queryKey: ['story-comments', storyId],
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/stories/{story_id}/comments', { params: { path: { story_id: storyId } } }),
      ),
  });
  const remove = useMutation({
    mutationFn: (commentId: string) =>
      unwrap(
        api.DELETE('/api/v1/stories/{story_id}/comments/{comment_id}', {
          params: { path: { story_id: storyId, comment_id: commentId } },
        }),
      ),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['story-comments', storyId] });
      await client.invalidateQueries({ queryKey: ['stories'] });
    },
  });

  // It rises once with everything in it, rather than twice: for «Завантажуємо…» and then for the words.
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      setWaited(true);
    }, PATIENCE);
    return () => {
      window.clearTimeout(timer);
      setWaited(false);
    };
  }, [open]);
  const risen = open && (waited || !comments.isPending);

  const arrived = comments.data?.some((item) => item.id === sent) ?? false;
  useEffect(() => {
    if (arrived)
      list.current
        ?.querySelector(`[data-comment="${CSS.escape(sent)}"]`)
        ?.scrollIntoView({ block: 'nearest' });
  }, [arrived, sent]);

  const line = (comment: StoryComment, body: string, to?: string): ReactNode => (
    <article className="st-comment" data-comment={comment.id}>
      <Avatar name={comment.author.alias} size="sm" appearance={comment.author.appearance} />
      <div>
        <header>
          <Link to={`/authors/${comment.author.slug}`}>{comment.author.alias}</Link>
          <UserBadge appearance={comment.author.appearance} size={14} />
          <time dateTime={comment.created_at}>{since(comment.created_at)}</time>
        </header>
        <p>
          {to ? <span className="st-comment-to">{to}, </span> : null}
          <RichText text={body} mentions />
        </p>
        <footer>
          {comment.author.slug === me ? null : (
            <button
              type="button"
              aria-label={`Відповісти: ${comment.author.alias}`}
              onClick={() => {
                onReply({ slug: comment.author.slug, alias: comment.author.alias });
              }}
            >
              <Reply aria-hidden="true" size={14} /> Відповісти
            </button>
          )}
          {comment.can_delete ? (
            <button
              type="button"
              aria-label="Видалити коментар"
              title="Видалити коментар"
              disabled={remove.isPending}
              onClick={() => {
                remove.mutate(comment.id);
              }}
            >
              <Trash2 aria-hidden="true" size={14} />
            </button>
          ) : null}
        </footer>
      </div>
    </article>
  );

  if (!present) return null;
  return (
    <div className={`st-drawer ${risen ? 'is-open' : ''}`} inert={!risen}>
      <section className="st-comments" aria-label="Коментарі">
        <header className="st-comments-head">
          <h2>Відгуки</h2>
          <button type="button" aria-label="Згорнути коментарі" onClick={onClose}>
            <X aria-hidden="true" size={18} />
          </button>
        </header>
        {comments.isPending ? <p className="st-comments-note">Завантажуємо…</p> : null}
        {comments.isError ? (
          <p className="st-comments-note" role="alert">
            {comments.error.message}
          </p>
        ) : null}
        {remove.isError ? (
          <p className="st-comments-note" role="alert">
            {remove.error.message}
          </p>
        ) : null}
        {comments.data?.length === 0 ? (
          <p className="st-comments-note">Поки що тиша. Залиш перше слово.</p>
        ) : null}
        <ul ref={list}>
          {threadsOf(comments.data ?? []).map(({ first, replies }) => (
            <li key={first.id}>
              {line(first, first.body)}
              {replies.length ? (
                <ul className="st-replies">
                  {replies.map(({ comment, to, body }) => (
                    <li key={comment.id}>{line(comment, body, to)}</li>
                  ))}
                </ul>
              ) : null}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

export function CommentField({
  storyId,
  answering,
  onStopAnswering,
  onTyping,
  onSent,
}: {
  storyId: string;
  answering: Answering | null;
  onStopAnswering: () => void;
  onTyping: (typing: boolean) => void;
  onSent: (id: string) => void;
}) {
  const client = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  // The name an answer opens with is what ties it to the person's words.
  const address = answering ? `@${answering.slug} ` : '';
  const send = useMutation({
    mutationFn: () =>
      unwrap(
        api.POST('/api/v1/stories/{story_id}/comments', {
          params: { path: { story_id: storyId } },
          body: { body: address + text.trim() },
        }),
      ),
    onSuccess: async (made) => {
      // The viewer may have moved on while the words were on their way: another story stays as it is.
      if (input.current) {
        setText('');
        // Sent from outside the field there is no blur to say that nothing is being written any more.
        onTyping(document.activeElement === input.current);
        onStopAnswering();
        onSent(made.id);
      }
      await client.invalidateQueries({ queryKey: ['story-comments', storyId] });
      await client.invalidateQueries({ queryKey: ['stories'] });
    },
  });

  useEffect(() => {
    if (answering) input.current?.focus();
  }, [answering]);

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (text.trim() && !send.isPending) send.mutate();
      }}
    >
      {send.isError ? (
        <p className="st-error" role="alert">
          {send.error.message}
        </p>
      ) : null}
      {answering ? (
        <p className="st-answering">
          <Reply aria-hidden="true" size={14} />
          <span>
            Відповідь для <b>{answering.alias}</b>
          </span>
          <button type="button" aria-label="Не відповідати" onClick={onStopAnswering}>
            <X aria-hidden="true" size={16} />
          </button>
        </p>
      ) : null}
      <div className="st-field">
        <input
          ref={input}
          aria-label={answering ? `Відповідь для ${answering.alias}` : 'Коментар'}
          placeholder={answering ? 'Твоя відповідь…' : 'Залиш кілька слів…'}
          value={text}
          maxLength={MOST - address.length}
          onFocus={() => {
            onTyping(true);
          }}
          onBlur={() => {
            onTyping(Boolean(text));
          }}
          onChange={(event) => {
            setText(event.target.value);
          }}
          onKeyDown={(event) => {
            // Escape leaves the answer first, and only then the story.
            if (event.key !== 'Escape' || !answering) return;
            event.preventDefault();
            onStopAnswering();
          }}
        />
        <button
          type="submit"
          className="st-send"
          aria-label="Надіслати"
          disabled={!text.trim() || send.isPending}
          // A tap must not close the phone's keyboard before the words are sent.
          onPointerDown={(event) => {
            event.preventDefault();
          }}
        >
          <span>
            <Send aria-hidden="true" size={18} />
          </span>
        </button>
      </div>
    </form>
  );
}
