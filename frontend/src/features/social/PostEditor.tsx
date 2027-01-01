import { useRef, useState } from 'react';

import { keepIndents } from '@/shared/lib/indents';
import { MentionList, useMentions } from '@/features/inbox/mentions';
import { FormatBar } from '@/shared/components/FormatBar';
import { RichField, type RichFieldElement } from '@/shared/components/RichField';

import { AddPictures, PictureList, usePictures } from './Pictures';
import { type Post, useEditPost } from './social';

/** What the server stores at most; it says itself when a place allows less. */
const LIMIT = 5000;

/** The writer changes the words and pictures of a post in place; its voice and link stay as they are. */
export function PostEditor({ post, onClose }: { post: Post; onClose: () => void }) {
  const edit = useEditPost();
  const [text, setText] = useState(post.body);
  const [title, setTitle] = useState(post.title ?? '');
  const attached = usePictures(post.media);
  const field = useRef<RichFieldElement>(null);
  const mentions = useMentions({ field, value: text, write: setText });
  // Only an announcement and a post that already has a headline carry one.
  const titled = !post.parent_id && (post.kind === 'announcement' || Boolean(post.title));
  const something =
    Boolean(text.trim() || attached.pictures.length || post.voice || post.link_url) ||
    Boolean(post.contest);
  const ready = something && text.length <= LIMIT && !edit.isPending && !attached.sending;
  const save = () => {
    if (!ready) return;
    edit.mutate(
      {
        id: post.id,
        change: {
          body: keepIndents(text),
          media_ids: attached.pictures.map((picture) => picture.id),
          ...(titled ? { title: title.trim() || null } : {}),
        },
      },
      { onSuccess: onClose },
    );
  };

  return (
    <form
      className="sp-post-edit"
      aria-label="Редагування"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      {titled ? (
        <input
          className="sp-composer-topic"
          aria-label="Заголовок"
          placeholder="Заголовок (необовʼязково)"
          value={title}
          maxLength={180}
          onChange={(event) => {
            setTitle(event.target.value);
          }}
        />
      ) : null}
      <FormatBar field={field} always links onChange={setText} />
      <RichField
        field={field}
        value={text}
        aria-label="Текст"
        // eslint-disable-next-line jsx-a11y/no-autofocus
        autoFocus
        maxLength={LIMIT + 200}
        onChange={(next, el) => {
          setText(next);
          mentions.track(el);
        }}
        onSelect={() => {
          if (field.current) mentions.track(field.current);
        }}
        onKeyDown={(event) => {
          if (mentions.onKeyDown(event)) return;
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            save();
          }
        }}
      />
      <MentionList mentions={mentions} />
      <PictureList state={attached} />
      {edit.error || attached.problem ? (
        <p className="sp-composer-error" role="alert">
          {edit.error?.message ?? attached.problem}
        </p>
      ) : null}
      <div className="sp-post-edit-actions">
        <AddPictures state={attached} />
        <button type="button" className="sp-button is-quiet" onClick={onClose}>
          Скасувати
        </button>
        <button type="submit" className="sp-button" disabled={!ready}>
          {edit.isPending ? 'Зберігаємо…' : 'Зберегти'}
        </button>
      </div>
    </form>
  );
}
