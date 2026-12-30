import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Reply, Send, Trash2, X } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import { useMe } from '@/features/auth/session';
import { UserBadge } from '@/features/economy/Cosmetics';
import { Avatar } from '@/features/shell/AppShell';
import { since } from '@/features/social/social';
import { api, unwrap } from '@/shared/api/client';
import { KEEP_UNSENT, type Outgoing, useOutgoing } from '@/shared/api/outgoing';
import { NotSent } from '@/shared/components/NotSent';
import { RichText } from '@/shared/components/RichText';

import { patchStory } from './api';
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

const listKey = (storyId: string) => ['story-comments', storyId];
const sendKey = (storyId: string) => ['story-comment', storyId];

/** What people said of a story: each thought with the answers to it gathered under it. */
export function Comments({
  storyId,
  open,
  onReply,
  onClose,
}: {
  storyId: string;
  open: boolean;
  onReply: (to: Answering) => void;
  onClose: () => void;
}) {
  const client = useQueryClient();
  const me = useMe().data;
  const outgoing = useOutgoing<string>(sendKey(storyId));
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
    queryKey: listKey(storyId),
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
    // Gone at once; it comes back if the server refuses.
    onMutate: async (commentId) => {
      await client.cancelQueries({ queryKey: listKey(storyId) });
      const before = client.getQueryData<StoryComment[]>(listKey(storyId));
      client.setQueryData<StoryComment[]>(listKey(storyId), (list) =>
        list?.filter((item) => item.id !== commentId),
      );
      patchStory(client, storyId, (story) => ({
        ...story,
        comments: Math.max(0, story.comments - 1),
      }));
      return before?.find((item) => item.id === commentId);
    },
    onError: (_error, _id, removed) => {
      if (removed)
        client.setQueryData<StoryComment[]>(listKey(storyId), (list) => [...(list ?? []), removed]);
      patchStory(client, storyId, (story) => ({ ...story, comments: story.comments + 1 }));
    },
    onSettled: () => {
      void client.invalidateQueries({ queryKey: listKey(storyId) });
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
  const risen = open && (waited || !comments.isPending || outgoing.length > 0);

  const known = comments.data ?? [];
  // One's own words are shown while they are on their way. They come last whatever this clock says.
  const newest = Math.max(0, ...known.map((item) => Date.parse(item.created_at)));
  const mine = new Map<string, Outgoing<string>>(outgoing.map((item) => [item.id, item]));
  const shown = me
    ? [
        ...known,
        ...outgoing.map((item, index) => ({
          id: item.id,
          body: item.variables,
          created_at: new Date(Math.max(Date.parse(item.at), newest + 1 + index)).toISOString(),
          author: { alias: me.alias, slug: me.slug, appearance: me.appearance },
          can_delete: false,
        })),
      ]
    : known;

  const written = outgoing.at(-1)?.id;
  useEffect(() => {
    if (written && risen)
      list.current
        ?.querySelector(`[data-comment="${CSS.escape(written)}"]`)
        ?.scrollIntoView({ block: 'nearest' });
  }, [written, risen, comments.isPending]);

  const line = (comment: StoryComment, body: string, to?: string): ReactNode => {
    const unsent = mine.get(comment.id);
    return (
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
            {comment.author.slug === me?.slug ? null : (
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
          {unsent ? <NotSent item={unsent} /> : null}
        </div>
      </article>
    );
  };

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
        {comments.isPending && !shown.length ? (
          <p className="st-comments-note">Завантажуємо…</p>
        ) : null}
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
        {comments.data && !shown.length ? (
          <p className="st-comments-note">Поки що тиша. Залиш перше слово.</p>
        ) : null}
        <ul ref={list}>
          {threadsOf(shown).map(({ first, replies }) => (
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
  talking,
  onTalk,
}: {
  storyId: string;
  answering: Answering | null;
  onStopAnswering: () => void;
  onTyping: (typing: boolean) => void;
  /** The comments are open. */
  talking: boolean;
  onTalk: () => void;
}) {
  const client = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const unsent = useOutgoing<string>(sendKey(storyId)).some((item) => item.failed);
  const [text, setText] = useState('');
  // The name an answer opens with is what ties it to the person's words.
  const address = answering ? `@${answering.slug} ` : '';
  const send = useMutation({
    mutationKey: sendKey(storyId),
    gcTime: KEEP_UNSENT,
    // One after another, so that they arrive in the order they were written.
    scope: { id: `story-comment-${storyId}` },
    mutationFn: (body: string) =>
      unwrap(
        api.POST('/api/v1/stories/{story_id}/comments', {
          params: { path: { story_id: storyId } },
          body: { body },
        }),
      ),
    onSuccess: (made) => {
      client.setQueryData<StoryComment[]>(listKey(storyId), (list) =>
        list && !list.some((item) => item.id === made.id) ? [...list, made] : list,
      );
      patchStory(client, storyId, (story) => ({ ...story, comments: story.comments + 1 }));
      void client.invalidateQueries({ queryKey: listKey(storyId) });
    },
  });

  useEffect(() => {
    if (answering) input.current?.focus();
  }, [answering]);

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const body = text.trim();
        if (!body) return;
        // The words are on the screen at once; the server is told meanwhile.
        send.mutate(address + body);
        setText('');
        // Sent from outside the field there is no blur to say that nothing is being written any more.
        onTyping(document.activeElement === input.current);
        onStopAnswering();
        onTalk();
      }}
    >
      {unsent && !talking ? (
        <p className="st-error" role="alert">
          Коментар не надіслано.{' '}
          <button type="button" className="underline" onClick={onTalk}>
            Показати
          </button>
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
          disabled={!text.trim()}
          // A tap must not close the phone's keyboard before the words are sent.
          onPointerDown={(event) => {
            event.preventDefault();
          }}
          onMouseDown={(event) => {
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
