import '@/styles/leaf.css';
import './post-in-message.css';

import { useQuery } from '@tanstack/react-query';
import { ArrowRight, X } from 'lucide-react';
import { type SyntheticEvent, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router';

import { useThread } from '@/features/social/social';
import { VoiceCard } from '@/features/social/VoiceCard';
import { api, unwrap } from '@/shared/api/client';
import { RichText } from '@/shared/components/RichText';

import { isWork, LONG, type PostCard, PostWho } from './PostInMessage';

const within = (event: SyntheticEvent) => {
  event.stopPropagation();
};

/** A post or a work read whole without leaving the chat. What the card holds is there at once. */
export function PostReader({ post, onClose }: { post: PostCard; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const work = isWork(post);
  const id = post.path.split('/').pop() ?? '';
  const thread = useThread(work ? '' : id);
  const whole = useQuery({
    queryKey: ['work', id],
    queryFn: () => unwrap(api.GET('/api/v1/works/{slug}', { params: { path: { slug: id } } })),
    enabled: work,
  });
  const full = thread.data?.post;
  const book = whole.data?.format === 'book';
  const text = work ? whole.data?.body || post.text : (full?.body ?? post.text);
  const waiting = work ? whole.isPending : thread.isPending;
  const failed = work ? whole.isError : thread.isError;
  const pictures = work
    ? post.picture
      ? [post.picture]
      : []
    : (full?.media.map((item) => item.url) ?? (post.picture ? [post.picture] : []));

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || dialog.open) return;
    // Older engines (and jsdom) may lack showModal; the open attribute still shows the window.
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }, []);

  return createPortal(
    // Escape closes it natively. The window belongs to a message in the tree of React: its presses,
    // swipes and keys must not reach that message.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <dialog
      ref={ref}
      // The card may hold only the beginning: then the window is tall at once and does not grow later.
      className={`post-reader ${work || post.text.length > LONG || post.picture ? 'is-tall' : ''}`}
      aria-label={post.title ?? `Допис: ${post.author.alias}`}
      onClose={onClose}
      onClick={(event) => {
        event.stopPropagation();
        if (event.target === event.currentTarget) onClose();
      }}
      onKeyDown={within}
      onContextMenu={within}
      onDoubleClick={within}
      onPointerDown={within}
      onPointerMove={within}
      onPointerUp={within}
      onTouchStart={within}
      onTouchMove={within}
      onTouchEnd={within}
    >
      <header>
        <PostWho post={post} />
        <button type="button" aria-label="Закрити" onClick={onClose}>
          <X aria-hidden="true" size={20} />
        </button>
      </header>
      {/* Scrolled with the keyboard too. */}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
      <div className="post-reader-page" tabIndex={0} role="region" aria-label="Текст">
        {post.title ? <h2>{post.title}</h2> : null}
        {pictures.map((url) => (
          <img key={url} src={url} alt="" />
        ))}
        {full?.voice ? <VoiceCard voice={full.voice} author={post.author.alias} /> : null}
        <div className="post-reader-text" aria-busy={waiting}>
          <RichText text={text} mentions={!work} compact={work} />
        </div>
        {waiting ? <p className="post-reader-note">Розгортаємо до кінця…</p> : null}
        {failed ? (
          <p className="post-reader-note" role="alert">
            Решта не завантажилась.{' '}
            <button type="button" onClick={() => void (work ? whole.refetch() : thread.refetch())}>
              Спробувати ще раз
            </button>
          </p>
        ) : null}
        {waiting || failed ? null : (
          <p className="post-reader-end" aria-hidden="true">
            ❧
          </p>
        )}
      </div>
      <footer>
        <Link to={post.path} onClick={onClose}>
          {book ? 'Читати книжку' : work ? 'До твору й обговорення' : 'До допису й відповідей'}{' '}
          <ArrowRight aria-hidden="true" size={16} />
        </Link>
      </footer>
    </dialog>,
    document.body,
  );
}
