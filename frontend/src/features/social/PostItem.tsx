import { BookOpen, Heart, Link2, MessageCircle, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';

import { Avatar } from '@/features/shell/AppShell';

import { type Post, since, useDeletePost, useLike } from './social';

/**
 * One post, in the feed, on a profile or in a thread. Not a card: a row with the avatar on the left and
 * a thin line under it when the post continues into the next one (a thread).
 */
export function PostItem({
  post,
  threadDown = false,
  focus = false,
  onReply,
}: {
  post: Post;
  /** Draws the line from this avatar down to the next post. */
  threadDown?: boolean;
  /** The post a thread page is about: larger text, full date. */
  focus?: boolean;
  /** Reply in place (thread page); otherwise the reply button opens the thread. */
  onReply?: () => void;
}) {
  const like = useLike();
  const remove = useDeletePost();
  const navigate = useNavigate();
  const [copied, setCopied] = useState(false);
  const href = `/posts/${post.id}`;
  const author = `/authors/${post.author.slug}`;

  const copy = async () => {
    const url = new URL(href, window.location.origin).toString();
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) {
        await navigator.share({ url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => {
        setCopied(false);
      }, 1600);
    } catch {
      /* Closing the share sheet is not an error. */
    }
  };

  return (
    <article
      className={`sp-post ${threadDown ? 'has-thread' : ''} ${focus ? 'is-focus' : ''}`}
      aria-labelledby={`post-${post.id}-by`}
    >
      <div className="sp-post-side">
        <Link to={author} tabIndex={-1} aria-hidden="true">
          <Avatar name={post.author.alias} />
        </Link>
      </div>
      <div className="sp-post-main">
        <header className="sp-post-head">
          <Link to={author} id={`post-${post.id}-by`} className="sp-post-name">
            {post.author.alias}
          </Link>
          <span className="sp-post-handle">@{post.author.slug}</span>
          <Link to={href} className="sp-post-time">
            <time
              dateTime={post.created_at}
              title={new Date(post.created_at).toLocaleString('uk-UA')}
            >
              {focus
                ? new Date(post.created_at).toLocaleString('uk-UA', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })
                : since(post.created_at)}
            </time>
          </Link>
        </header>

        {post.reply_to && !focus ? (
          <p className="sp-post-replying">
            у відповідь <Link to={`/authors/${post.reply_to.slug}`}>@{post.reply_to.slug}</Link>
          </p>
        ) : null}

        {focus ? (
          <p className="sp-post-body">{post.body}</p>
        ) : (
          // The text opens the thread for pointer users; the time link does it for the keyboard.
          // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
          <p
            className="sp-post-body is-link"
            onClick={() => {
              if (!window.getSelection()?.toString()) void navigate(href);
            }}
          >
            {post.body}
          </p>
        )}

        {post.work ? (
          <Link to={`/works/${post.work.slug}`} className="sp-post-work">
            <BookOpen aria-hidden="true" size={18} />
            <span>
              <strong>{post.work.title}</strong>
              <small>
                {post.work.author.alias} · {post.work.minutes} хв читання
              </small>
            </span>
          </Link>
        ) : null}

        <footer className="sp-post-actions">
          <button
            type="button"
            className={`sp-action sp-like ${post.liked ? 'is-on' : ''}`}
            aria-pressed={post.liked}
            aria-label={post.liked ? 'Прибрати вподобання' : 'Вподобати'}
            onClick={() => {
              like.mutate({ id: post.id, like: !post.liked });
            }}
          >
            <Heart aria-hidden="true" size={19} fill={post.liked ? 'currentColor' : 'none'} />
            {post.like_count ? <span>{post.like_count}</span> : null}
          </button>
          {onReply ? (
            <button type="button" className="sp-action" aria-label="Відповісти" onClick={onReply}>
              <MessageCircle aria-hidden="true" size={19} />
              {post.reply_count ? <span>{post.reply_count}</span> : null}
            </button>
          ) : (
            <Link
              to={href}
              className="sp-action"
              aria-label={`Відповіді: ${String(post.reply_count)}`}
            >
              <MessageCircle aria-hidden="true" size={19} />
              {post.reply_count ? <span>{post.reply_count}</span> : null}
            </Link>
          )}
          <button
            type="button"
            className="sp-action"
            aria-label="Скопіювати посилання"
            onClick={() => void copy()}
          >
            <Link2 aria-hidden="true" size={19} />
            {copied ? <span>Скопійовано</span> : null}
          </button>
          {post.mine ? (
            <button
              type="button"
              className="sp-action sp-delete"
              aria-label="Видалити допис"
              disabled={remove.isPending}
              onClick={() => {
                if (window.confirm('Видалити допис разом із відповідями на нього?')) {
                  remove.mutate(post.id, {
                    onSuccess: () => {
                      if (focus) void navigate('/reader');
                    },
                  });
                }
              }}
            >
              <Trash2 aria-hidden="true" size={17} />
            </button>
          ) : null}
        </footer>
      </div>
    </article>
  );
}
