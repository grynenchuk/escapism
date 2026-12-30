import './share-post.css';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, CircleDashed, Link2, Send, Users, Wand2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';

import { useCommunities } from '@/features/communities/api';
import { GroupFace } from '@/features/inbox/InboxParts';
import { useIsPremium } from '@/features/premium/api';
import type { StoryPost } from '@/features/stories/api';
import { PostFace, WorkFace } from '@/features/stories/StoryCards';
import { StoryEditor } from '@/features/stories/StoryEditor';
import { CARD } from '@/features/stories/textStyle';
import { useVisibleArea } from '@/features/stories/useVisibleArea';
import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import { Loader } from '@/shared/components/Loader';
import { plain } from '@/shared/lib/rich';
import { shareLink } from '@/shared/lib/shareLink';

import { ChatPicker, type ChatPlace, keyOf, pathOf, sendTo } from './ChatPicker';
import { type Post, useCreatePost } from './social';

export type SharedWork = Pick<
  components['schemas']['WorkCard'],
  'slug' | 'title' | 'author' | 'cover_url'
>;
type Where = 'story' | 'chat' | 'community';

const PLACES = [
  { id: 'chat', name: 'У чат', icon: Send },
  { id: 'story', name: 'В історію', icon: CircleDashed },
  { id: 'community', name: 'У спільноту', icon: Users },
] as const;

/**
 * The paper plane of a post or a work: the chats are there at once, one's own story and a community are a press
 * away, and so is the address itself. To a chat or a community only the address travels, never the words
 * themselves: there the server shows a card to those who may read it. A story shows the words as a card,
 * so the server takes only a post that anyone may read.
 */
export function SharePost({
  onClose,
  ...thing
}: ({ post: Post } | { work: SharedWork }) & { onClose: () => void }) {
  const post = 'post' in thing ? thing.post : null;
  const work = 'work' in thing ? thing.work : null;
  const ref = useRef<HTMLDialogElement>(null);
  const client = useQueryClient();
  const [where, setWhere] = useState<Where>('chat');
  const [community, setCommunity] = useState('');
  const [places, setPlaces] = useState<ChatPlace[]>([]);
  const [caption, setCaption] = useState('');
  const [copied, setCopied] = useState(false);
  const [decorating, setDecorating] = useState(false);
  const card: StoryPost | null = post && {
    id: post.id,
    title: post.title ?? post.topic,
    text: post.body.slice(0, 600),
    author: post.author,
    comment: Boolean(post.parent_id ?? post.work),
    work_title: post.work?.title ?? null,
  };
  const path = post ? `/posts/${post.id}` : `/works/${work?.slug ?? ''}`;
  const url = new URL(path, window.location.origin).toString();

  const about = work
    ? `«${work.title}», ${work.author.alias}`
    : `${post?.author.alias ?? ''}: ${post?.title ?? plain(post?.body.slice(0, 120) ?? '')}`;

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
            ...(post ? { post_id: post.id } : { work_slug: work?.slug ?? null }),
            caption: caption.trim(),
            background: 'night',
            card: CARD,
            frame: '',
          },
        }),
      ),
    onSuccess: () => client.invalidateQueries({ queryKey: ['stories'] }),
  });

  const chat = useMutation({
    mutationFn: async (chosen: ChatPlace[]) => {
      const sent: ChatPlace[] = [];
      for (const place of chosen) {
        sent.push(await sendTo(client, place, `${caption.trim()}\n${url}`.trim()));
        // Where it has arrived is no longer chosen: a second try goes only to the rest.
        setPlaces((left) => left.filter((item) => keyOf(item) !== keyOf(place)));
      }
      return sent;
    },
  });

  useVisibleArea(ref);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || dialog.open) return;
    // Older engines (and jsdom) may lack showModal; the open attribute still shows the window.
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }, []);

  const hours = useIsPremium() ? 48 : 24;
  const busy = story.isPending || publish.isPending || chat.isPending;
  const done = story.isSuccess || publish.isSuccess || chat.isSuccess;
  const failed = story.error ?? publish.error ?? chat.error;
  const [first, ...others] = chat.data ?? [];
  // Sent to several chats, there is no single place to look at.
  const seen = story.isSuccess
    ? '/community'
    : publish.isSuccess
      ? `/communities/${community}`
      : first && !others.length
        ? pathOf(first)
        : null;
  const send = () => {
    if (where === 'story') story.mutate();
    else if (where === 'chat') chat.mutate(places);
    else publish.mutate({ community, body: caption.trim(), link_url: url });
  };
  const copy = async () => {
    if (await shareLink(url)) setCopied(true);
  };

  if (decorating)
    return (
      // The editor belongs to a post in the tree of React: its clicks and keys must not open the post.
      // eslint-disable-next-line jsx-a11y/no-static-element-interactions
      <div
        onClick={(event) => {
          event.stopPropagation();
        }}
        onKeyDown={(event) => {
          event.stopPropagation();
        }}
      >
        <StoryEditor
          start={{ ...(card ? { post: card } : work ? { work } : {}), caption: caption.trim() }}
          onClose={onClose}
        />
      </div>
    );
  return (
    // Escape closes it natively; the handlers only keep the window's clicks and keys inside it.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <dialog
      ref={ref}
      className="share-post"
      aria-label={work ? `Поділитися твором «${work.title}»` : 'Поділитися дописом'}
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
          <div>
            <h2>Поділитися</h2>
            <p>{about}</p>
          </div>
          <button
            type="button"
            className="share-link"
            aria-label={copied ? 'Скопійовано' : 'Скопіювати посилання'}
            onClick={() => void copy()}
          >
            {copied ? (
              <Check aria-hidden="true" size={17} />
            ) : (
              <Link2 aria-hidden="true" size={17} />
            )}
            {copied ? 'Скопійовано' : 'Посилання'}
          </button>
          <button type="button" className="share-close" aria-label="Закрити" onClick={onClose}>
            <X aria-hidden="true" size={18} />
          </button>
        </header>
        {done ? (
          <div className="share-post-done" role="status">
            <Check aria-hidden="true" size={32} />
            <p>
              {story.isSuccess
                ? `Уже у твоїй історії: її видно ${String(hours)} ${hours === 24 ? 'години' : 'годин'}.`
                : chat.isSuccess
                  ? chat.data.length > 1
                    ? `Надіслано в чати: ${String(chat.data.length)}.`
                    : 'Надіслано.'
                  : 'Опубліковано у спільноті.'}
            </p>
            {seen ? (
              <Link to={seen} onClick={onClose}>
                Переглянути
              </Link>
            ) : null}
          </div>
        ) : (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              send();
            }}
          >
            <div className="share-where" role="group" aria-label="Куди поділитися">
              {PLACES.map(({ id, name, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={where === id}
                  disabled={busy}
                  onClick={() => {
                    setWhere(id);
                  }}
                >
                  <Icon aria-hidden="true" size={18} /> {name}
                </button>
              ))}
            </div>
            <div className="share-body">
              {where === 'chat' ? <ChatPicker places={places} onChange={setPlaces} /> : null}
              {where === 'chat' && (post?.community ?? post?.event) ? (
                <p className="share-note">
                  Картку закритого допису побачать лише ті, хто має до нього доступ.
                </p>
              ) : null}
              {where === 'community' ? (
                mine.isPending ? (
                  <Loader label="Шукаємо твої спільноти…" />
                ) : mine.isError ? (
                  <p role="alert" className="share-post-error">
                    Спільноти не завантажились.
                  </p>
                ) : groups.length ? (
                  <ul>
                    {groups.map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          className="share-chat"
                          aria-pressed={community === item.slug}
                          onClick={() => {
                            setCommunity(item.slug);
                          }}
                        >
                          <GroupFace chat={item} />
                          <span>
                            <strong>{item.name}</strong>
                            <small>Дописом з посиланням</small>
                          </span>
                          <i aria-hidden="true">
                            {community === item.slug ? <Check size={15} /> : null}
                          </i>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>
                    Ти ще не в жодній спільноті.{' '}
                    <Link to="/community" onClick={onClose}>
                      Знайти
                    </Link>
                  </p>
                )
              ) : null}
              {where === 'story' ? (
                <div className="share-post-look st-stage is-night">
                  {card ? <PostFace post={card} /> : work ? <WorkFace work={work} /> : null}
                </div>
              ) : null}
              {where === 'story' ? (
                <button
                  type="button"
                  className="share-post-copy"
                  disabled={busy}
                  onClick={() => {
                    setDecorating(true);
                  }}
                >
                  <Wand2 aria-hidden="true" size={18} /> Оформити в редакторі
                </button>
              ) : null}
            </div>
            <div className="share-foot">
              {failed ? (
                <p role="alert" className="share-post-error">
                  {failed.message}
                </p>
              ) : null}
              <textarea
                aria-label="Твій коментар"
                placeholder="Додай кілька слів…"
                rows={1}
                maxLength={240}
                value={caption}
                onChange={(event) => {
                  setCaption(event.target.value);
                }}
              />
              <button
                type="submit"
                className="share-post-send"
                disabled={
                  busy ||
                  (where === 'community' && !community) ||
                  (where === 'chat' && !places.length)
                }
              >
                {busy
                  ? 'Надсилаємо…'
                  : where === 'chat'
                    ? places.length > 1
                      ? `Надіслати (${String(places.length)})`
                      : 'Надіслати'
                    : where === 'story'
                      ? 'Додати'
                      : 'Опублікувати'}
              </button>
            </div>
          </form>
        )}
      </div>
    </dialog>
  );
}
