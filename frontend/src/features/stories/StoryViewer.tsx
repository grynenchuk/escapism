import './stories.css';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Heart, MessageCircle, Send, Trash2, X } from 'lucide-react';
import { type CSSProperties, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import { UserBadge } from '@/features/economy/Cosmetics';
import { Avatar, hue } from '@/features/shell/AppShell';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { coverImage } from '@/shared/lib/coverImage';
import { usePrefersReducedMotion } from '@/shared/motion';
import { RichText } from '@/shared/components/RichText';

type Story = components['schemas']['StoryOut'];

/** One ring per author: their stories in the order they were added, newest author first. */
export function byAuthor(stories: Story[]): Story[][] {
  const groups = new Map<string, Story[]>();
  for (const story of stories)
    groups.set(story.author.slug, [story, ...(groups.get(story.author.slug) ?? [])]);
  return [...groups.values()];
}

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
  const order = byAuthor(stories).flat();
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

  if (!story) return null;
  const own = order.filter((item) => item.author.slug === story.author.slug);
  const position = own.findIndex((item) => item.id === story.id);
  // Shown at once, before the server answers.
  const pending = like.isPending && like.variables.id === story.id ? like.variables.liked : null;
  const liked = pending ?? story.liked;
  const likes = story.likes + (liked === story.liked ? 0 : liked ? 1 : -1);
  const paused = held || typing || talking;

  return (
    // Arrow keys move between stories; every action also has a button.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <dialog
      ref={ref}
      className="st-viewer"
      aria-label={`Історія · ${story.author.alias}`}
      onClose={onClose}
      onKeyDown={(event) => {
        if (event.target instanceof HTMLInputElement) return;
        if (event.key === 'ArrowRight') show(at + 1);
        if (event.key === 'ArrowLeft') show(Math.max(0, at - 1));
      }}
    >
      <div
        className={`st-stage ${story.work.cover_url ? 'has-picture' : ''}`}
        style={{ '--h': hue(story.work.title) } as CSSProperties}
      >
        {story.work.cover_url ? (
          <span className="st-backdrop" style={coverImage(story.work.cover_url)} />
        ) : null}

        <div className="st-bars" aria-hidden="true">
          {own.map((item, index) => (
            <span key={item.id}>
              {index < position ? <i className="is-full" /> : null}
              {index === position ? (
                <i
                  key={item.id}
                  className={still ? 'is-full' : 'is-running'}
                  style={{ animationPlayState: paused ? 'paused' : 'running' }}
                  onAnimationEnd={() => {
                    show(at + 1);
                  }}
                />
              ) : null}
            </span>
          ))}
        </div>

        <header className="st-head">
          <Link to={`/authors/${story.author.slug}`} className="st-author">
            <Avatar name={story.author.alias} size="sm" appearance={story.author.appearance} />
            <strong>{story.author.alias}</strong>
            <UserBadge appearance={story.author.appearance} size={14} />
          </Link>
          {story.mine ? (
            <button
              type="button"
              aria-label="Видалити історію"
              disabled={remove.isPending}
              onClick={() => {
                if (window.confirm('Видалити цю історію?')) remove.mutate(story.id);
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
          onPointerDown={() => {
            setHeld(true);
          }}
          onPointerUp={() => {
            setHeld(false);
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
          <Link to={`/works/${story.work.slug}`} className="st-work">
            <small>{story.work.category?.label ?? 'Твір'}</small>
            <strong>{story.work.title}</strong>
            <small>
              {story.work.author.alias} · {story.work.minutes} хв читання
            </small>
            <span>Відкрити твір →</span>
          </Link>
          {story.caption ? <p className="st-caption">{story.caption}</p> : null}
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
              like.mutate({ id: story.id, liked: !liked });
            }}
          >
            <Heart aria-hidden="true" size={22} fill={liked ? 'currentColor' : 'none'} />
            {likes ? <span>{likes}</span> : null}
          </button>
        </footer>
      </div>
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
              <Link to={`/authors/${comment.author.slug}`}>{comment.author.alias}</Link>{' '}
              <RichText text={comment.body} />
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
