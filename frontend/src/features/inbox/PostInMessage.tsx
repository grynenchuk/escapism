import '@/styles/leaf.css';
import './post-in-message.css';

import { ArrowRight, Mic } from 'lucide-react';
import { useState } from 'react';

import { Avatar } from '@/features/shell/AppShell';
import type { components } from '@/shared/api/schema';
import { RichPreview } from '@/shared/components/RichText';

import { duration } from './Attachment';
import { PostReader } from './PostReader';
import { useHold } from './useHold';

export type PostCard = components['schemas']['PostCard'];

export const isWork = (post: PostCard) => post.path.startsWith('/works/');

/** Whose it is and where it comes from. */
export function PostWho({ post }: { post: PostCard }) {
  const about = isWork(post)
    ? 'Твір'
    : post.work_title
      ? `про твір «${post.work_title}»`
      : (post.place ?? null);
  return (
    <span className="msg-post-who">
      <Avatar name={post.author.alias} size="sm" appearance={post.author.appearance} />
      <span>
        <b>{post.author.alias}</b>
        {about ? <small>{about}</small> : null}
      </span>
    </span>
  );
}

/** From this length the card surely shows only the beginning. */
export const LONG = 180;

/** A post or a work someone sent into a chat, as a leaf with a line of gold. A press opens it whole, here. */
export function PostInMessage({ post }: { post: PostCard }) {
  const hold = useHold();
  const [reading, setReading] = useState(false);
  return (
    <>
      <button
        type="button"
        className="msg-post"
        aria-haspopup="dialog"
        {...hold.handlers}
        onClick={() => {
          if (!hold.wasHeld()) setReading(true);
        }}
      >
        {post.picture ? <img src={post.picture} alt="" loading="lazy" draggable={false} /> : null}
        <PostWho post={post} />
        {post.title ? <strong>{post.title}</strong> : null}
        {post.text ? (
          <span className="msg-post-text">
            <RichPreview text={post.text} compact />
          </span>
        ) : null}
        {post.seconds ? (
          <span className="msg-post-voice">
            <Mic aria-hidden="true" size={15} /> Прочитано вголос, {duration(post.seconds)}
          </span>
        ) : null}
        <span className="msg-post-go">
          {post.seconds && !post.text
            ? 'Послухати'
            : isWork(post) || post.text.length > LONG
              ? 'Читати повністю'
              : 'Відкрити'}{' '}
          <ArrowRight aria-hidden="true" size={15} />
        </span>
      </button>
      {reading ? (
        <PostReader
          post={post}
          onClose={() => {
            setReading(false);
          }}
        />
      ) : null}
    </>
  );
}
