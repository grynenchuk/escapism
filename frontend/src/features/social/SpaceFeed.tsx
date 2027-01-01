import './social.css';

import { MessageCircle } from 'lucide-react';
import { useRef, useState } from 'react';
import { useNavigate } from 'react-router';

import { keepIndents } from '@/shared/lib/indents';
import { Button } from '@/shared/components/Button';
import { Notice } from '@/shared/components/Notice';
import { FormatBar } from '@/shared/components/FormatBar';
import { RichField, type RichFieldElement } from '@/shared/components/RichField';
import { plain } from '@/shared/lib/rich';
import { askConfirm } from '@/shared/popups/popups';

import { Composer } from './Composer';
import { FeedList } from './FeedList';
import {
  type Post,
  type Space,
  useDeletePost,
  useEditPost,
  useSpacePosts,
  useUnpublished,
} from './social';

/**
 * The posts of a community or an event: writing, one's drafts, and the feed. What the viewer may do
 * is decided by the page, from the server's answer about the community or event.
 */
export function SpaceFeed({
  space,
  canWrite,
  canAnnounce,
  closedNote,
}: {
  space: Space;
  canWrite: boolean;
  canAnnounce: boolean;
  /** Why there is no field for writing. */
  closedNote: string;
}) {
  const [announcements, setAnnouncements] = useState(false);
  const posts = useSpacePosts(space, announcements ? 'announcement' : undefined);
  return (
    <div className="sp-space">
      {canWrite || canAnnounce ? (
        <>
          <Composer
            space={space}
            canAnnounce={canAnnounce}
            placeholder="Напиши щось для всіх тут…"
            submitLabel="Опублікувати"
          />
          <Unpublished space={space} status="draft" />
          <Unpublished space={space} status="scheduled" />
        </>
      ) : (
        <p className="text-quiet">{closedNote}</p>
      )}
      <div className="sp-tabs" role="tablist" aria-label="Які дописи">
        {[false, true].map((only) => (
          <button
            key={String(only)}
            type="button"
            role="tab"
            aria-selected={announcements === only}
            onClick={() => {
              setAnnouncements(only);
            }}
          >
            {only ? 'Оголошення' : 'Усі дописи'}
          </button>
        ))}
      </div>
      <FeedList
        query={posts}
        inSpace
        readOnly={!canWrite}
        empty={
          <div className="sp-empty">
            <MessageCircle aria-hidden="true" size={36} />
            <p>{announcements ? 'Оголошень поки немає.' : 'Тут ще ніхто не писав.'}</p>
          </div>
        }
      />
    </div>
  );
}

function here(post: Post, space: Space): boolean {
  return (space.kind === 'community' ? post.community?.slug : post.event?.slug) === space.slug;
}

/** One's drafts, or the posts waiting for their time. */
function Unpublished({ space, status }: { space: Space; status: 'draft' | 'scheduled' }) {
  const query = useUnpublished(status);
  const items = query.data?.items.filter((post) => here(post, space)) ?? [];
  if (!items.length) return null;
  const title = status === 'draft' ? 'Мої чернетки' : 'Заплановані';
  return (
    <section aria-label={title} className="sp-drafts">
      <h3>{title}</h3>
      <ul>
        {items.map((post) => (
          <Draft key={post.id} post={post} />
        ))}
      </ul>
    </section>
  );
}

function Draft({ post }: { post: Post }) {
  const edit = useEditPost();
  const remove = useDeletePost();
  const navigate = useNavigate();
  const [text, setText] = useState<string | null>(null);
  const field = useRef<RichFieldElement>(null);
  const failed = edit.error ?? remove.error;
  return (
    <li>
      {text === null ? (
        <p>{post.title ?? (plain(post.body) || post.link_url || 'Зображення без тексту')}</p>
      ) : (
        <>
          <FormatBar field={field} onChange={setText} links ornaments />
          <RichField
            field={field}
            className="writing-paper"
            aria-label="Текст чернетки"
            value={text}
            onChange={setText}
          />
        </>
      )}
      {post.status === 'scheduled' && post.published_at ? (
        <small>Вийде {new Date(post.published_at).toLocaleString('uk-UA')}</small>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {text === null ? (
          <>
            <Button
              disabled={edit.isPending}
              onClick={() => {
                edit.mutate({ id: post.id, change: { status: 'published' } });
              }}
            >
              Опублікувати зараз
            </Button>
            <Button
              look="secondary"
              onClick={() => {
                setText(post.body);
              }}
            >
              Змінити
            </Button>
            <Button look="quiet" onClick={() => void navigate(`/posts/${post.id}`)}>
              Переглянути
            </Button>
            <Button
              look="quiet"
              disabled={remove.isPending}
              onClick={() => {
                void askConfirm({
                  title: 'Видалити чернетку?',
                  confirmLabel: 'Видалити',
                  danger: true,
                }).then((yes) => {
                  if (yes) remove.mutate(post.id);
                });
              }}
            >
              Видалити
            </Button>
          </>
        ) : (
          <>
            <Button
              busy={edit.isPending}
              onClick={() => {
                edit.mutate(
                  { id: post.id, change: { body: keepIndents(text) } },
                  {
                    onSuccess: () => {
                      setText(null);
                    },
                  },
                );
              }}
            >
              Зберегти
            </Button>
            <Button
              look="quiet"
              onClick={() => {
                setText(null);
              }}
            >
              Скасувати
            </Button>
          </>
        )}
      </div>
      {failed ? <Notice tone="error" title={failed.message} /> : null}
    </li>
  );
}
