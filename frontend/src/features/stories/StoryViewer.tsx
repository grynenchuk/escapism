import './stories.css';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronUp, Eye, MessageCircle, Pencil, Trash2, Users, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router';

import { LikeHeart } from '@/features/works/LikeHeart';
import { useFlip } from '@/features/works/useFlip';
import { UserBadge } from '@/features/economy/Cosmetics';
import { Avatar } from '@/features/shell/AppShell';
import { api, unwrap } from '@/shared/api/client';
import { coverImage } from '@/shared/lib/coverImage';
import { plural } from '@/shared/lib/plural';
import { usePrefersReducedMotion } from '@/shared/motion';
import { askConfirm } from '@/shared/popups/popups';

import { patchStory, type Story } from './api';
import { byOwner, ownerKey, ownerName } from './group';
import { type Answering, CommentField, Comments } from './StoryComments';
import { StoryEditor } from './StoryEditor';
import { PostFace, WorkFace } from './StoryCards';
import { StoryFrame } from './StoryFrame';
import { StoryCanvas, StoryGlow } from './StoryStage';
import { StoryViews } from './StoryViews';
import { warm } from './warm';

/** A press longer than this is reading, not a tap. */
const HOLD = 350;

/** A browser may refuse sound before the person has touched the page: then the clip goes on without it. */
async function play(clip: HTMLVideoElement) {
  try {
    await clip.play();
  } catch (error) {
    if (!(error instanceof DOMException) || error.name !== 'NotAllowedError' || clip.muted) return;
    clip.muted = true;
    await clip.play().catch(() => undefined);
  }
}

/**
 * Stories full screen: a bar per story fills and moves on, a tap on either side goes back or forward,
 * and holding, typing or reading comments stops the clock.
 */
export function StoryViewer({
  stories,
  start,
  talk = false,
  onClose,
}: {
  stories: Story[];
  /** The story to open with. */
  start: string;
  /** With its comments open. */
  talk?: boolean;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const client = useQueryClient();
  const still = usePrefersReducedMotion();
  const [currentId, setCurrentId] = useState(start);
  const [held, setHeld] = useState(false);
  const [typing, setTyping] = useState(false);
  const [talking, setTalking] = useState(talk);
  const [looking, setLooking] = useState(false);
  const [answering, setAnswering] = useState<Answering | null>(null);
  const [editing, setEditing] = useState(false);
  const [asking, setAsking] = useState(false);
  // The story whose like was given just now: only that heart beats.
  const [burst, setBurst] = useState('');
  // The order is fixed when the viewer opens: marking a story seen must not shuffle it.
  const [ids] = useState(() => byOwner(stories).flatMap((group) => group.map((item) => item.id)));
  const order = ids.flatMap((id) => stories.filter((item) => item.id === id));
  const video = useRef<HTMLVideoElement>(null);
  const bar = useRef<HTMLElement>(null);
  const press = useRef<{ x: number; y: number; time: number } | null>(null);
  /** The press was a swipe or a hold, so the click that may follow it is not a tap. */
  const spent = useRef(false);
  // The photo that has arrived: until then there is nothing to look at and the clock waits.
  const [arrived, setArrived] = useState('');
  const at = order.findIndex((item) => item.id === currentId);
  const story = order[at];
  const flipLike = useFlip(story?.liked ?? false, story?.id);
  const go = (id: string) => {
    setTalking(false);
    setLooking(false);
    setTyping(false);
    setAnswering(null);
    setCurrentId(id);
  };
  // A story may expire or be removed while it is watched: the next one still there takes its place.
  const heir = story
    ? undefined
    : ids.slice(ids.indexOf(currentId) + 1).find((id) => order.some((item) => item.id === id));
  if (heir) {
    setEditing(false);
    go(heir);
  }
  const over = !story && !heir;
  useEffect(() => {
    // Left open with nothing to show, it would not open again.
    if (over) onClose();
  }, [over, onClose]);

  useEffect(() => {
    if (ref.current?.open) return;
    ref.current?.showModal();
    // The window itself takes the focus: left to the browser, it goes to the author's name and boxes it.
    ref.current?.focus();
  }, []);

  const show = (index: number) => {
    const next = order[index];
    if (!next) {
      onClose();
      return;
    }
    go(next.id);
  };

  // Shown at once, before the server answers.
  const mark = (id: string, liked: boolean) => {
    patchStory(client, id, (item) =>
      item.liked === liked
        ? item
        : { ...item, liked, likes: Math.max(0, item.likes + (liked ? 1 : -1)) },
    );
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
    meta: { free: true },
    // Taps in a row reach the server in the same order.
    scope: { id: 'story-like' },
    onMutate: ({ id, liked }) => {
      mark(id, liked);
    },
    onError: (_error, { id, liked }) => {
      mark(id, !liked);
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) =>
      unwrap(api.DELETE('/api/v1/stories/{story_id}', { params: { path: { story_id: id } } })),
    onSuccess: async () => {
      onClose();
      await client.invalidateQueries({ queryKey: ['stories'] });
    },
  });

  const photo = story?.media?.content_type.startsWith('image/') ? story.media.id : '';
  const paused =
    held ||
    typing ||
    talking ||
    looking ||
    editing ||
    asking ||
    (photo !== '' && arrived !== photo);
  const unseen = story && !story.seen ? story.id : null;
  useEffect(() => {
    if (!unseen) return;
    void api
      .PUT('/api/v1/stories/{story_id}/view', { params: { path: { story_id: unseen } } })
      .then(({ response }) => {
        if (response.ok) patchStory(client, unseen, (item) => ({ ...item, seen: true }));
      })
      // Not counted this time: it will be when the story is opened again.
      .catch(() => undefined);
  }, [unseen, client]);
  // The next ones come while this one is watched, but not before it: it needs the network first.
  const ready = Boolean(story) && (photo === '' || arrived === photo);
  const ahead = useRef<Story[]>([]);
  useEffect(() => {
    ahead.current = order.slice(at + 1, at + 3);
  });
  useEffect(() => {
    if (ready) for (const item of ahead.current) warm(item);
  }, [ready, currentId]);
  useEffect(() => {
    if (paused) video.current?.pause();
    else if (video.current) void play(video.current);
  }, [paused, currentId]);

  if (!story) return null;
  const clip = story.media?.content_type.startsWith('video/') ?? false;
  const own = order.filter((item) => ownerKey(item) === ownerKey(story));
  const position = own.findIndex((item) => item.id === story.id);
  const { liked, likes } = story;

  // Out of the page's own markup: opened inside a greeting or a card, the story's words would take
  // that block's font, colour and margins and look different from page to page.
  return createPortal(
    // Arrow keys move between stories; every action also has a button.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <dialog
      ref={ref}
      className="st-viewer"
      tabIndex={-1}
      aria-label={`Історія · ${ownerName(story)}`}
      // The editor inside closing must not close the viewer.
      onClose={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onKeyDown={(event) => {
        // React also reports the keys of the editor, which stands outside this window: there an arrow
        // would put another story under the changes being made.
        if (!event.currentTarget.contains(event.target as Node)) return;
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

        <StoryGlow key={`glow-${story.id}`} media={story.media} />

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

        {remove.isError ? (
          <p className="st-error" role="alert">
            Не вдалося видалити історію. {remove.error.message}
          </p>
        ) : null}

        <div
          className="st-body"
          onPointerDown={(event) => {
            setHeld(true);
            spent.current = false;
            press.current = { x: event.clientX, y: event.clientY, time: event.timeStamp };
          }}
          onPointerUp={(event) => {
            setHeld(false);
            const from = press.current;
            press.current = null;
            if (!from) return;
            const dx = event.clientX - from.x;
            const dy = event.clientY - from.y;
            // Swipe down to leave; sideways to move to the neighbouring ring.
            if (dy > 90 && dy > Math.abs(dx)) {
              spent.current = true;
              onClose();
            } else if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy)) {
              spent.current = true;
              show(dx < 0 ? at - position + own.length : Math.max(0, at - position - 1));
            } else if (
              event.timeStamp - from.time > HOLD &&
              (event.target as Element).closest('.st-tap')
            ) {
              // Held to read: the story goes on from where it stopped. A slow press on a link opens it.
              spent.current = true;
            }
          }}
          onClickCapture={(event) => {
            // A click of the keyboard, which counts no presses, is always meant.
            if (!spent.current || event.detail === 0) return;
            event.preventDefault();
            event.stopPropagation();
            spent.current = false;
          }}
          onPointerCancel={() => {
            press.current = null;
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
          <StoryFrame frame={story.frame} />
          <StoryCanvas
            key={story.id}
            media={story.media}
            texts={story.texts}
            link={story.link}
            card={
              story.post
                ? {
                    label: 'Допис',
                    place: story.card,
                    face: (
                      <Link to={`/posts/${story.post.id}`}>
                        <PostFace post={story.post} />
                      </Link>
                    ),
                  }
                : story.work
                  ? {
                      label: 'Твір',
                      place: story.card,
                      face: (
                        <Link to={`/works/${story.work.slug}`}>
                          <WorkFace
                            work={story.work}
                            about={`${story.work.category?.label ?? 'Твір'} · ${String(story.work.minutes)} хв`}
                          />
                        </Link>
                      ),
                    }
                  : null
            }
            onPhoto={() => {
              setArrived(photo);
            }}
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
            {story.caption ? <p className="st-caption">{story.caption}</p> : null}
          </StoryCanvas>
        </div>

        <Comments
          key={`comments-${story.id}`}
          open={talking}
          storyId={story.id}
          onReply={setAnswering}
          onClose={() => {
            setTalking(false);
            setAnswering(null);
          }}
        />

        {looking ? (
          <StoryViews
            key={`views-${story.id}`}
            storyId={story.id}
            onClose={() => {
              setLooking(false);
            }}
          />
        ) : null}

        {story.views === null ? null : (
          <button
            type="button"
            className="st-views"
            aria-expanded={looking}
            onClick={() => {
              setTalking(false);
              setAnswering(null);
              setLooking(!looking);
            }}
          >
            <Eye aria-hidden="true" size={18} />
            {story.views
              ? `${String(story.views)} ${plural(story.views, 'перегляд', 'перегляди', 'переглядів')}`
              : 'Ще без переглядів'}
            <ChevronUp aria-hidden="true" size={16} />
          </button>
        )}

        <footer className="st-foot">
          <CommentField
            key={story.id}
            storyId={story.id}
            onTyping={(now) => {
              setTyping(now);
              // The phone's keyboard needs the room the list takes.
              if (now) setLooking(false);
            }}
            answering={answering}
            onStopAnswering={() => {
              setAnswering(null);
            }}
            talking={talking}
            onTalk={() => {
              setLooking(false);
              setTalking(true);
            }}
          />
          <button
            type="button"
            aria-pressed={talking}
            aria-label={`Коментарі: ${String(story.comments)}`}
            onClick={() => {
              setLooking(false);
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
            onClick={() => {
              const next = flipLike();
              setBurst(next ? story.id : '');
              like.mutate({ id: story.id, liked: next });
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
    </dialog>,
    document.body,
  );
}
