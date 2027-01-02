import {
  BookOpen,
  ExternalLink,
  Hash,
  Link2,
  MessageCircle,
  PenLine,
  Pin,
  PinOff,
  Send,
  Trash2,
  Heart,
} from 'lucide-react';
import { type CSSProperties, Fragment, useState } from 'react';
import { Link, useNavigate } from 'react-router';

import { OutcomeCard } from '@/features/contests/OutcomeCard';
import { UserBadge } from '@/features/economy/Cosmetics';
import { ReportButton } from '@/features/feedback/ReportButton';
import { PromoteButton } from '@/features/premium/PromoteButton';
import { Likers } from '@/features/works/Likers';
import { Avatar, hue } from '@/features/shell/AppShell';
import { DotsMenu } from '@/shared/components/DotsMenu';
import { RichPreview, RichText } from '@/shared/components/RichText';
import { plain } from '@/shared/lib/rich';
import { askConfirm } from '@/shared/popups/popups';

import { LikeHeart } from '@/features/works/LikeHeart';
import { useFlip } from '@/features/works/useFlip';
import { PostEditor } from './PostEditor';
import { Reactions } from './Reactions';
import { SharePost } from './SharePost';
import { type Post, type PostFriends, since, useDeletePost, useReact, usePinPost } from './social';
import { VoiceCard } from './VoiceCard';

/**
 * The attached address as a card. The site's own pages open in place; others in a new tab. Only web
 * addresses become links.
 */
function AttachedLink({ url }: { url: string }) {
  if (!/^https?:\/\//i.test(url) || !URL.canParse(url)) return null;
  const to = new URL(url);
  const site = to.hostname.replace(/^www\./, '');
  if (to.origin === window.location.origin)
    return (
      <Link className="sp-post-link" to={`${to.pathname}${to.search}${to.hash}`}>
        <Link2 aria-hidden="true" size={18} />
        <span>
          <strong>
            {to.pathname.startsWith('/posts/') ? 'Допис на Escapism' : 'Сторінка Escapism'}
          </strong>
          <small>Відкрити</small>
        </span>
      </Link>
    );
  return (
    <a className="sp-post-link" href={url} target="_blank" rel="noopener noreferrer nofollow ugc">
      <ExternalLink aria-hidden="true" size={18} />
      <span>
        <strong>{site}</strong>
        <small>{url}</small>
      </span>
    </a>
  );
}

/** Which of the people one follows answered or reacted, and so why the post is here. */
function FriendsLine({ friends }: { friends: PostFriends }) {
  const rest = friends.count - friends.people.length;
  return (
    <p className="sp-post-friends">
      {(['replied', 'liked'] as const).map((action) => {
        const people = friends.people.filter((one) => one.action === action);
        if (!people.length) return null;
        const Icon = action === 'replied' ? MessageCircle : Heart;
        return (
          <span key={action}>
            <Icon aria-hidden="true" size={13} />
            <span className="sr-only">{action === 'replied' ? 'Відповіді: ' : 'Вподобання: '}</span>
            {people.map(({ author }, at) => (
              <Fragment key={author.slug}>
                {at ? ', ' : null}
                <Link to={`/authors/${author.slug}`}>{author.alias}</Link>
              </Fragment>
            ))}
          </span>
        );
      })}
      {rest > 0 ? <span>і ще {rest}</span> : null}
    </p>
  );
}

/**
 * One post, in the feed, on a profile or in a thread. Not a card: a row with the avatar on the left and
 * a thin line under it when the post continues into the next one (a thread).
 */
export function PostItem({
  post,
  threadDown = false,
  focus = false,
  showSubject = false,
  onReply,
  openOnTap = false,
  inSpace = false,
}: {
  post: Post;
  /** Draws the line from this avatar down to the next post. */
  threadDown?: boolean;
  /** The post a thread page is about: larger text, full date. */
  focus?: boolean;
  /** Names the work or topic the comment belongs to (lists outside the work page). */
  showSubject?: boolean;
  /** Reply in place; otherwise the reply button opens the thread. */
  onReply?: (() => void) | undefined;
  /** As in Threads: a tap anywhere on the post opens its thread. */
  openOnTap?: boolean;
  /** Shown on the page of its own community or event: no need to name it. */
  inSpace?: boolean;
}) {
  const react = useReact();
  const [burst, setBurst] = useState(false);
  const flipLike = useFlip(post.my_reaction === 'like', post.id);
  const pin = usePinPost();
  // Posts of communities and events take any reaction; comments elsewhere stay a like.
  const spaced = Boolean(post.community ?? post.event);
  const home = post.community
    ? { to: `/communities/${post.community.slug}`, name: post.community.name }
    : post.event
      ? { to: `/events/${post.event.slug}?tab=discussion`, name: post.event.title }
      : null;
  const remove = useDeletePost();
  const navigate = useNavigate();
  const [sharing, setSharing] = useState(false);
  const [asking, setAsking] = useState(false);
  const [editing, setEditing] = useState(false);
  const href = `/posts/${post.id}`;
  const author = `/authors/${post.author.slug}`;
  // A topic opened with its own wording as the text: the headline already says it all.
  const topicOnly =
    showSubject && !post.work && Boolean(post.topic) && post.topic?.trim() === post.body.trim();
  const what = spaced ? 'допис' : 'коментар';
  const confirmRemove = () => {
    void askConfirm({
      title: `Видалити ${what}?`,
      message: 'Відповіді на нього теж зникнуть.',
      confirmLabel: 'Видалити',
      danger: true,
    }).then((yes) => {
      if (!yes) return;
      remove.mutate(post.id, {
        onSuccess: () => {
          if (focus)
            void navigate(
              home?.to ?? (post.work ? `/works/${post.work.slug}#discussion` : '/discussions'),
            );
        },
      });
    });
  };

  return (
    // Pointer shortcut only: the keyboard opens the thread with the time or reply link inside.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <article
      className={`sp-post ${threadDown ? 'has-thread' : ''} ${focus ? 'is-focus' : ''} ${openOnTap ? 'is-openable' : ''}`}
      onClick={
        openOnTap
          ? (event) => {
              // Links and buttons inside keep doing their own thing; selecting text is not a tap.
              const own = (event.target as Element).closest(
                'a, button, input, textarea, form, .dots-menu',
              );
              if (!own && !window.getSelection()?.toString()) void navigate(href);
            }
          : undefined
      }
      aria-labelledby={`post-${post.id}-by`}
    >
      <div className="sp-post-side">
        <Link to={author} tabIndex={-1} aria-hidden="true">
          <Avatar name={post.author.alias} appearance={post.author.appearance} />
        </Link>
      </div>
      <div className="sp-post-main">
        <header className="sp-post-head">
          <Link to={author} id={`post-${post.id}-by`} className="sp-post-name">
            {post.author.alias}
            <UserBadge appearance={post.author.appearance} />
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
          {post.edited_at ? <span className="sp-post-edited">змінено</span> : null}
          {post.mine ? (
            <DotsMenu
              label={`Дії з твоїм ${spaced ? 'дописом' : 'коментарем'}`}
              title="Редагувати, видалити, вподобання"
              className="sp-post-menu"
              disabled={remove.isPending}
            >
              <button
                type="button"
                onClick={() => {
                  setEditing(true);
                }}
              >
                <PenLine aria-hidden="true" size={17} /> Редагувати
              </button>
              {post.status === 'published' ? (
                <button
                  type="button"
                  onClick={() => {
                    setAsking(true);
                  }}
                >
                  <Heart aria-hidden="true" size={17} /> Хто вподобав
                </button>
              ) : null}
              <button
                type="button"
                className="is-danger"
                onClick={() => {
                  confirmRemove();
                }}
              >
                <Trash2 aria-hidden="true" size={17} /> Видалити
              </button>
            </DotsMenu>
          ) : null}
        </header>
        {post.friends ? <FriendsLine friends={post.friends} /> : null}

        {post.pinned || post.kind === 'announcement' || (home && !inSpace) ? (
          <p className="sp-post-marks">
            {post.pinned ? <span>Закріплено</span> : null}
            {post.kind === 'announcement' ? <strong>Оголошення</strong> : null}
            {home && !inSpace ? <Link to={home.to}>{home.name}</Link> : null}
          </p>
        ) : null}
        {post.title && !editing ? <h3 className="sp-post-title">{post.title}</h3> : null}

        {showSubject && post.work ? (
          // What the comment is about: the work, and the very lines discussed (or how it opens).
          <Link
            to={`/works/${post.work.slug}#discussion`}
            className="sp-work-ctx"
            style={{ '--h': hue(post.work.title) } as CSSProperties}
          >
            <span className="sp-work-ctx-head">
              <BookOpen aria-hidden="true" size={14} />
              <strong>{post.work.title}</strong>
              <small>
                · {post.work.author.alias}
                <UserBadge appearance={post.work.author.appearance} size={14} />
              </small>
            </span>
            {post.quote ? (
              <span className="sp-work-ctx-quote">{post.quote}</span>
            ) : (
              <>
                <span className="sp-work-ctx-label">Про твір загалом</span>
                {post.work.excerpt ? (
                  <span className="sp-work-ctx-quote is-excerpt">
                    <RichPreview
                      text={
                        post.work.excerpt.length > 180
                          ? `${post.work.excerpt.slice(0, 180)}…`
                          : post.work.excerpt
                      }
                    />
                  </span>
                ) : null}
              </>
            )}
          </Link>
        ) : showSubject && post.topic ? (
          // A topic reads as the headline of its thread and opens it.
          <Link to={href} className="sp-topic">
            <span className="sp-topic-label">
              <Hash aria-hidden="true" size={12} />
              Тема
            </span>
            <strong className="sp-topic-title">{post.topic}</strong>
          </Link>
        ) : null}

        {post.reply_to && !focus ? (
          <p className="sp-post-replying">
            у відповідь <Link to={`/authors/${post.reply_to.slug}`}>@{post.reply_to.slug}</Link>
          </p>
        ) : null}

        {post.quote && !(showSubject && post.work) ? (
          <blockquote className="sp-quote">{plain(post.quote)}</blockquote>
        ) : null}

        {post.media.length && !editing ? (
          <ul className="sp-post-media">
            {post.media.map((media, at) => (
              <li key={media.id}>
                <a href={media.url} target="_blank" rel="noreferrer">
                  <img
                    src={media.thumb_url}
                    alt={`Зображення ${String(at + 1)}`}
                    width={media.width ?? undefined}
                    height={media.height ?? undefined}
                    loading="lazy"
                  />
                </a>
              </li>
            ))}
          </ul>
        ) : null}

        {editing ? (
          <PostEditor
            post={post}
            onClose={() => {
              setEditing(false);
            }}
          />
        ) : topicOnly || !post.body ? null : focus ? (
          <p className="sp-post-body">
            <RichText text={post.body} mentions tags />
          </p>
        ) : (
          // The text opens the thread for pointer users; the time link does it for the keyboard.
          // eslint-disable-next-line jsx-a11y/click-events-have-key-events
          <p
            className="sp-post-body is-link"
            onClick={
              // With `openOnTap` the whole post already does this.
              openOnTap
                ? undefined
                : (event) => {
                    const link = (event.target as Element).closest('a, button');
                    if (!link && !window.getSelection()?.toString()) void navigate(href);
                  }
            }
          >
            <RichText text={post.body} mentions tags />
          </p>
        )}

        {post.voice ? <VoiceCard voice={post.voice} author={post.author.alias} /> : null}
        {post.contest ? <OutcomeCard outcome={post.contest} /> : null}
        {post.link_url ? <AttachedLink url={post.link_url} /> : null}

        <footer className="sp-post-actions">
          <button
            type="button"
            className={`sp-action sp-like ${post.my_reaction === 'like' ? 'is-on' : ''}`}
            aria-pressed={post.my_reaction === 'like'}
            aria-label={post.my_reaction === 'like' ? 'Прибрати вподобання' : 'Вподобати'}
            onClick={() => {
              const like = flipLike();
              setBurst(like);
              react.mutate({ id: post.id, kind: like ? 'like' : null });
            }}
          >
            <LikeHeart liked={post.my_reaction === 'like'} burst={burst} size={19} />
            {post.reactions.like ? <span>{post.reactions.like}</span> : null}
          </button>
          <Reactions post={post} />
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
            aria-label="Надіслати або поділитися"
            title="Надіслати або поділитися"
            onClick={() => {
              setSharing(true);
            }}
          >
            <Send aria-hidden="true" size={19} />
          </button>
          {asking ? (
            <Likers
              of={{ post: post.id }}
              onClose={() => {
                setAsking(false);
              }}
            />
          ) : null}
          {post.mine ? null : (
            <ReportButton targetType="post" target={post.id} className="sp-action" />
          )}
          {post.mine && !post.parent_id && post.status === 'published' ? (
            <PromoteButton target={{ post_id: post.id }} className="sp-action" label="Просунути" />
          ) : null}
          {post.can_pin ? (
            <button
              type="button"
              className="sp-action"
              aria-label={post.pinned ? 'Відкріпити' : 'Закріпити'}
              disabled={pin.isPending}
              onClick={() => {
                pin.mutate({ id: post.id, pin: !post.pinned });
              }}
            >
              {post.pinned ? (
                <PinOff aria-hidden="true" size={17} />
              ) : (
                <Pin aria-hidden="true" size={17} />
              )}
            </button>
          ) : null}
          {post.can_delete && !post.mine ? (
            <button
              type="button"
              className="sp-action sp-delete"
              aria-label={`Видалити ${what}`}
              disabled={remove.isPending}
              onClick={confirmRemove}
            >
              <Trash2 aria-hidden="true" size={17} />
            </button>
          ) : null}
        </footer>
        {sharing ? (
          <SharePost
            post={post}
            onClose={() => {
              setSharing(false);
            }}
          />
        ) : null}
      </div>
    </article>
  );
}
