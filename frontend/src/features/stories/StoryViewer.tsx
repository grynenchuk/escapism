import './stories.css';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageCircle, Pencil, Send, Trash2, Users, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import { LikeHeart } from '@/features/works/LikeHeart';
import { UserBadge } from '@/features/economy/Cosmetics';
import { Avatar } from '@/features/shell/AppShell';
import { api, unwrap } from '@/shared/api/client';
import { coverImage } from '@/shared/lib/coverImage';
import { usePrefersReducedMotion } from '@/shared/motion';
import { RichText } from '@/shared/components/RichText';
import { askConfirm } from '@/shared/popups/popups';

import type { Story } from './api';
import { byOwner, ownerKey, ownerName } from './group';
import { StoryEditor } from './StoryEditor';
import { StoryCanvas } from './StoryStage';

/**
 * Stories full screen: a bar per story fills and moves on, a tap on either side goes back or forward,
 * and holding, typing or reading comments stops the clock.
 */
export function StoryViewer({
  stories,
  start,
  onClose,
}: {
  stories: Story[];
  /** The story to open with. */
  start: string;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const client = useQueryClient();
  const still = usePrefersReducedMotion();
  const [currentId, setCurrentId] = useState(start);
  const [held, setHeld] = useState(false);
  const [typing, setTyping] = useState(false);
  const [talking, setTalking] = useState(false);
  const [editing, setEditing] = useState(false);
  const [asking, setAsking] = useState(false);
  // The story whose like was given just now: only that heart beats.
  const [burst, setBurst] = useState('');
  // The order is fixed when the viewer opens: marking a story seen must not shuffle it.
  const [ids] = useState(() => byOwner(stories).flatMap((group) => group.map((item) => item.id)));
  const order = ids.flatMap((id) => stories.filter((item) => item.id === id));
  const video = useRef<HTMLVideoElement>(null);
  const bar = useRef<HTMLElement>(null);
  const press = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const at = order.findIndex((item) => item.id === currentId);
  const story = order[at];

  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);

  const show = (index: number) => {
    const next = order[index];
    if (!next) {
      onClose();
      return;
    }
    setTalking(false);
    setTyping(false);
    setCurrentId(next.id);
  };

  const like = useMutation({
    mutationFn: ({ id, liked }: { id: string; liked: boolean }) => {
      const params = { path: { story_id: id } };
      return unwrap(
        liked
          ? api.PUT('/api/v1/stories/{story_id}/like', { params })
          : api.DELETE('/api/v1/stories/{story_id}/like', { params }),
      );
    },
    onSettled: () => client.invalidateQueries({ queryKey: ['stories'] }),
  });
  const remove = useMutation({
    mutationFn: (id: string) =>
      unwrap(api.DELETE('/api/v1/stories/{story_id}', { params: { path: { story_id: id } } })),
    onSuccess: async () => {
      onClose();
      await client.invalidateQueries({ queryKey: ['stories'] });
    },
  });

  const paused = held || typing || talking || editing || asking;
  const unseen = story && !story.seen ? story.id : null;
  useEffect(() => {
    if (!unseen) return;
    void api
      .PUT('/api/v1/stories/{story_id}/view', { params: { path: { story_id: unseen } } })
      .then(() => client.invalidateQueries({ queryKey: ['stories'] }));
  }, [unseen, client]);
  useEffect(() => {
    if (paused) video.current?.pause();
    // A browser may refuse sound before the person has touched the page.
    else void Promise.resolve(video.current?.play()).catch(() => undefined);
  }, [paused, currentId]);

  if (!story) return null;
  const clip = story.media?.content_type.startsWith('video/') ?? false;
  const own = order.filter((item) => ownerKey(item) === ownerKey(story));
  const position = own.findIndex((item) => item.id === story.id);
  // Shown at once, before the server answers.
  const pending = like.isPending && like.variables.id === story.id ? like.variables.liked : null;
  const liked = pending ?? story.liked;
  const likes = story.likes + (liked === story.liked ? 0 : liked ? 1 : -1);

  return (
    // Arrow keys move between stories; every action also has a button.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <dialog
      ref={ref}
      className="st-viewer"
      aria-label={`Історія · ${ownerName(story)}`}
      // The editor inside closing must not close the viewer.
      onClose={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onKeyDown={(event) => {
        // Arrows typed into a field move the cursor, not the stories.
        if ((event.target as Element).closest('input, textarea, select')) return;
        if (event.key === 'ArrowRight') show(at + 1);
        if (event.key === 'ArrowLeft') show(Math.max(0, at - 1));
      }}
    >
      <div
        className={`st-stage is-${story.background} ${story.work?.cover_url ? 'has-picture' : ''}`}
      >
        {story.work?.cover_url && !story.media ? (
          <span className="st-backdrop" style={coverImage(story.work.cover_url)} />
        ) : null}

        <div className="st-bars" aria-hidden="true">
          {own.map((item, index) => (
            <span key={item.id}>
              {index < position ? <i className="is-full" /> : null}
              {index === position ? (
                clip ? (
                  // A video's own clock moves the bar.
                  <i key={item.id} ref={bar} style={{ transform: 'scaleX(0)' }} />
                ) : (
                  <i
                    key={item.id}
                    className={still ? 'is-full' : 'is-running'}
                    style={{ animationPlayState: paused ? 'paused' : 'running' }}
                    onAnimationEnd={() => {
                      show(at + 1);
                    }}
                  />
                )
              ) : null}
            </span>
          ))}
        </div>

        <header className="st-head">
          {story.community ? (
            <div className="st-author">
              <Users aria-hidden="true" size={20} />
              <p>
                <Link to={`/communities/${story.community.slug}`}>
                  <strong>{story.community.name}</strong>
                </Link>
                <small>
                  Спільнота · <Link to={`/authors/${story.author.slug}`}>{story.author.alias}</Link>
                </small>
              </p>
            </div>
          ) : (
            <Link to={`/authors/${story.author.slug}`} className="st-author">
              <Avatar name={story.author.alias} size="sm" appearance={story.author.appearance} />
              <strong>{story.author.alias}</strong>
              <UserBadge appearance={story.author.appearance} size={14} />
            </Link>
          )}
          {story.can_edit ? (
            <button
              type="button"
              aria-label="Редагувати історію"
              onClick={() => {
                setEditing(true);
              }}
            >
              <Pencil aria-hidden="true" size={18} />
            </button>
          ) : null}
          {story.can_delete ? (
            <button
              type="button"
              aria-label="Видалити історію"
              disabled={remove.isPending}
              onClick={() => {
                // The story waits under the question instead of moving on to the next one.
                setAsking(true);
                void askConfirm({
                  title: 'Видалити цю історію?',
                  confirmLabel: 'Видалити',
                  danger: true,
                }).then((yes) => {
                  setAsking(false);
                  if (yes) remove.mutate(story.id);
                });
              }}
            >
              <Trash2 aria-hidden="true" size={18} />
            </button>
          ) : null}
          <button type="button" aria-label="Закрити" onClick={onClose}>
            <X aria-hidden="true" size={20} />
          </button>
        </header>

        <div
          className="st-body"
          onPointerDown={(event) => {
            setHeld(true);
            swiped.current = false;
            press.current = { x: event.clientX, y: event.clientY };
          }}
          onPointerUp={(event) => {
            setHeld(false);
            const from = press.current;
            if (!from) return;
            const dx = event.clientX - from.x;
            const dy = event.clientY - from.y;
            // Swipe down to leave; sideways to move to the neighbouring ring.
            if (dy > 90 && dy > Math.abs(dx)) {
              swiped.current = true;
              onClose();
            } else if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy)) {
              swiped.current = true;
              show(dx < 0 ? at - position + own.length : Math.max(0, at - position - 1));
            }
          }}
          onClickCapture={(event) => {
            if (!swiped.current) return;
            // A swipe that ended over a link or a side is not a tap on it.
            event.preventDefault();
            event.stopPropagation();
            swiped.current = false;
          }}
          onPointerCancel={() => {
            setHeld(false);
          }}
          onPointerLeave={() => {
            setHeld(false);
          }}
        >
          <button
            type="button"
            className="st-tap is-back"
            aria-label="Попередня історія"
            onClick={() => {
              show(Math.max(0, at - 1));
            }}
          />
          <button
            type="button"
            className="st-tap is-next"
            aria-label="Наступна історія"
            onClick={() => {
              show(at + 1);
            }}
          />
          <StoryCanvas
            media={story.media}
            texts={story.texts}
            link={story.link}
            video={{
              ref: video,
              onTime: (share) => {
                if (bar.current) bar.current.style.transform = `scaleX(${String(share)})`;
              },
              onEnd: () => {
                show(at + 1);
              },
            }}
          >
            {story.work ? (
              <Link to={`/works/${story.work.slug}`} className="st-work">
                <small>{story.work.category?.label ?? 'Твір'}</small>
                <strong>{story.work.title}</strong>
                <small>
                  {story.work.author.alias} · {story.work.minutes} хв читання
                </small>
                <span>Відкрити твір →</span>
              </Link>
            ) : null}
            {story.caption ? <p className="st-caption">{story.caption}</p> : null}
          </StoryCanvas>
        </div>

        {talking ? <Comments storyId={story.id} /> : null}

        <footer className="st-foot">
          <CommentField
            key={story.id}
            storyId={story.id}
            onTyping={setTyping}
            onSent={() => {
              setTalking(true);
            }}
          />
          <button
            type="button"
            aria-pressed={talking}
            aria-label={`Коментарі: ${String(story.comments)}`}
            onClick={() => {
              setTalking(!talking);
            }}
          >
            <MessageCircle aria-hidden="true" size={22} />
            {story.comments ? <span>{story.comments}</span> : null}
          </button>
          <button
            type="button"
            aria-pressed={liked}
            aria-label="Подобається"
            className={liked ? 'is-liked' : ''}
            disabled={like.isPending}
            onClick={() => {
              setBurst(liked ? '' : story.id);
              like.mutate({ id: story.id, liked: !liked });
            }}
          >
            <LikeHeart liked={liked} burst={burst === story.id} size={22} />
            {likes ? <span>{likes}</span> : null}
          </button>
        </footer>
      </div>
      {editing ? (
        <StoryEditor
          story={story}
          onClose={() => {
            setEditing(false);
          }}
        />
      ) : null}
    </dialog>
  );
}

function Comments({ storyId }: { storyId: string }) {
  const client = useQueryClient();
  const comments = useQuery({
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
  return (
    <section className="st-comments" aria-label="Коментарі">
      {comments.isPending ? <p>Завантажуємо…</p> : null}
      {comments.isError ? <p role="alert">{comments.error.message}</p> : null}
      {comments.data?.length === 0 ? <p>Ще ніхто не відгукнувся.</p> : null}
      <ul>
        {comments.data?.map((comment) => (
          <li key={comment.id}>
            <p>
              <Link to={`/authors/${comment.author.slug}`}>{comment.author.alias}</Link>
              <UserBadge appearance={comment.author.appearance} size={14} />{' '}
              <RichText text={comment.body} mentions />
            </p>
            {comment.can_delete ? (
              <button
                type="button"
                aria-label="Видалити коментар"
                disabled={remove.isPending}
                onClick={() => {
                  remove.mutate(comment.id);
                }}
              >
                <Trash2 aria-hidden="true" size={14} />
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

function CommentField({
  storyId,
  onTyping,
  onSent,
}: {
  storyId: string;
  onTyping: (typing: boolean) => void;
  onSent: () => void;
}) {
  const client = useQueryClient();
  const [text, setText] = useState('');
  const send = useMutation({
    mutationFn: () =>
      unwrap(
        api.POST('/api/v1/stories/{story_id}/comments', {
          params: { path: { story_id: storyId } },
          body: { body: text },
        }),
      ),
    onSuccess: async () => {
      setText('');
      onSent();
      await client.invalidateQueries({ queryKey: ['story-comments', storyId] });
      await client.invalidateQueries({ queryKey: ['stories'] });
    },
  });
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (text.trim()) send.mutate();
      }}
    >
      {send.isError ? (
        <p className="st-error" role="alert">
          {send.error.message}
        </p>
      ) : null}
      <input
        aria-label="Коментар"
        placeholder="Відповісти…"
        value={text}
        maxLength={500}
        onFocus={() => {
          onTyping(true);
        }}
        onBlur={() => {
          onTyping(Boolean(text));
        }}
        onChange={(event) => {
          setText(event.target.value);
        }}
      />
      {text.trim() ? (
        <button type="submit" aria-label="Надіслати" disabled={send.isPending}>
          <Send aria-hidden="true" size={18} />
        </button>
      ) : null}
    </form>
  );
}
