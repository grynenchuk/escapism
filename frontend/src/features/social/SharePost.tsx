import './share-post.css';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, CircleDashed, Link2, Users, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import { useCommunities } from '@/features/communities/api';
import { useIsPremium } from '@/features/premium/api';
import { api, unwrap } from '@/shared/api/client';
import { Loader } from '@/shared/components/Loader';

import { type Post, useCreatePost } from './social';

type Where = 'story' | 'community';

/**
 * «Поділитися»: first where — one's own story, a community, or just the address — then an optional
 * line of one's own. Only the address travels, never the words of the post: whoever may not read the
 * original does not read it through the copy.
 */
export function SharePost({ post, onClose }: { post: Post; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const client = useQueryClient();
  const [where, setWhere] = useState<Where>('story');
  const [community, setCommunity] = useState('');
  const [caption, setCaption] = useState('');
  const [copied, setCopied] = useState(false);
  const url = new URL(`/posts/${post.id}`, window.location.origin).toString();

  const mine = useCommunities({ mine: true }, 50);
  const groups = (mine.data?.pages.flatMap((page) => page.items) ?? []).filter(
    (item) => item.my_status === 'active',
  );
  const publish = useCreatePost();
  const story = useMutation({
    mutationFn: () =>
      unwrap(
        api.POST('/api/v1/stories', {
          body: {
            caption: caption.trim() || `Допис від ${post.author.alias}`,
            background: 'plum',
            link: { url, label: 'Відкрити допис' },
          },
        }),
      ),
    onSuccess: () => client.invalidateQueries({ queryKey: ['stories'] }),
  });

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || dialog.open) return;
    // Older engines (and jsdom) may lack showModal; the open attribute still shows the window.
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }, []);

  const hours = useIsPremium() ? 48 : 24;
  const busy = story.isPending || publish.isPending;
  const done = story.isSuccess || publish.isSuccess;
  const failed = story.error ?? publish.error;
  const send = () => {
    if (where === 'story') story.mutate();
    else publish.mutate({ community, body: caption.trim(), link_url: url });
  };
  const copy = async () => {
    try {
      if (matchMedia('(pointer: coarse)').matches) await navigator.share({ url });
      else {
        await navigator.clipboard.writeText(url);
        setCopied(true);
      }
    } catch {
      /* Closing the system share sheet is not an error. */
    }
  };

  return (
    // Escape closes it natively; the handlers only keep the window's clicks and keys inside it.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <dialog
      ref={ref}
      className="share-post"
      aria-label="Поділитися дописом"
      onClose={onClose}
      // A window inside a post: its clicks must not open the post.
      onClick={(event) => {
        event.stopPropagation();
        if (event.target === event.currentTarget) onClose();
      }}
      onKeyDown={(event) => {
        event.stopPropagation();
      }}
    >
      <div className="share-post-box">
        <header>
          <h2>Поділитися</h2>
          <button type="button" aria-label="Закрити" onClick={onClose}>
            <X aria-hidden="true" size={18} />
          </button>
        </header>
        {done ? (
          <div className="share-post-done" role="status">
            <Check aria-hidden="true" size={32} />
            <p>
              {story.isSuccess
                ? `Уже у твоїй історії: її видно ${String(hours)} ${hours === 24 ? 'години' : 'годин'}.`
                : 'Опубліковано у спільноті.'}
            </p>
            <Link
              to={story.isSuccess ? '/community' : `/communities/${community}`}
              onClick={onClose}
            >
              Переглянути
            </Link>
          </div>
        ) : (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              send();
            }}
          >
            <fieldset>
              <legend>Куди поділитися?</legend>
              <label>
                <input
                  type="radio"
                  name="where"
                  checked={where === 'story'}
                  onChange={() => {
                    setWhere('story');
                  }}
                />
                <CircleDashed aria-hidden="true" size={20} />
                <span>
                  <strong>В історію профілю</strong>
                  <small>На {hours === 24 ? '24 години' : '48 годин'}, з посиланням на допис</small>
                </span>
              </label>
              <label>
                <input
                  type="radio"
                  name="where"
                  checked={where === 'community'}
                  onChange={() => {
                    setWhere('community');
                  }}
                />
                <Users aria-hidden="true" size={20} />
                <span>
                  <strong>У спільноту</strong>
                  <small>Дописом з посиланням</small>
                </span>
              </label>
            </fieldset>
            {where === 'community' ? (
              mine.isPending ? (
                <Loader label="Шукаємо твої спільноти…" />
              ) : mine.isError ? (
                <p role="alert" className="share-post-error">
                  Спільноти не завантажились.
                </p>
              ) : groups.length ? (
                <select
                  aria-label="Спільнота"
                  value={community}
                  onChange={(event) => {
                    setCommunity(event.target.value);
                  }}
                >
                  <option value="">Обери спільноту</option>
                  {groups.map((item) => (
                    <option key={item.id} value={item.slug}>
                      {item.name}
                    </option>
                  ))}
                </select>
              ) : (
                <p>
                  Ти ще не в жодній спільноті.{' '}
                  <Link to="/community" onClick={onClose}>
                    Знайти
                  </Link>
                </p>
              )
            ) : null}
            <textarea
              aria-label="Твій коментар"
              placeholder="Додай кілька слів (необовʼязково)"
              rows={2}
              maxLength={240}
              value={caption}
              onChange={(event) => {
                setCaption(event.target.value);
              }}
            />
            {failed ? (
              <p role="alert" className="share-post-error">
                {failed.message}
              </p>
            ) : null}
            <button
              type="submit"
              className="share-post-send"
              disabled={busy || (where === 'community' && !community)}
            >
              {busy ? 'Надсилаємо…' : 'Поділитися'}
            </button>
          </form>
        )}
        <button type="button" className="share-post-copy" onClick={() => void copy()}>
          <Link2 aria-hidden="true" size={18} />
          {copied ? 'Скопійовано' : 'Скопіювати посилання'}
        </button>
      </div>
    </dialog>
  );
}
