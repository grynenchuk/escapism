import { ImagePlus, X } from 'lucide-react';
import { useRef, useState } from 'react';

import { IMAGE_TYPES, shrinkImage } from '@/shared/lib/shrinkImage';

import { type Media, useDeleteMedia, useUploadMedia } from './social';

const MOST_PICTURES = 10;

type Picture = Pick<Media, 'id' | 'thumb_url'>;

/** The pictures of a post being written or changed. `kept` are the ones it already has. */
export function usePictures(kept: Picture[] = []) {
  const [pictures, setPictures] = useState<Picture[]>(kept);
  const [problem, setProblem] = useState('');
  const [sending, setSending] = useState(false);
  const upload = useUploadMedia();
  const drop = useDeleteMedia();
  // Uploaded here and not in any post yet: only these may be thrown away at once.
  const fresh = useRef(new Set<string>());

  const attach = async (files: File[]) => {
    setProblem('');
    setSending(true);
    try {
      // One at a time: the pictures keep the order they were picked in.
      for (const file of files.slice(0, MOST_PICTURES - pictures.length)) {
        const media = await upload.mutateAsync(await shrinkImage(file));
        fresh.current.add(media.id);
        setPictures((now) => [...now, media]);
      }
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'Зображення не прийнято.');
    } finally {
      setSending(false);
    }
  };
  const remove = (id: string) => {
    if (fresh.current.delete(id)) drop.mutate(id);
    setPictures((now) => now.filter((item) => item.id !== id));
  };
  const clear = () => {
    fresh.current.clear();
    setPictures([]);
  };

  return { pictures, problem, sending, attach, remove, clear };
}

type Pictures = ReturnType<typeof usePictures>;

/** The button that picks pictures. The field being written in keeps its focus. */
export function AddPictures({ state }: { state: Pictures }) {
  return (
    // A press must not take the focus away: a bare comment field would fold its tools under the finger.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <label
      className="sp-composer-tool"
      title="Додати зображення"
      onMouseDown={(event) => {
        event.preventDefault();
      }}
    >
      <ImagePlus aria-hidden="true" size={19} />
      <span className={state.sending ? '' : 'sr-only'}>
        {state.sending ? 'Завантажуємо…' : 'Додати зображення'}
      </span>
      <input
        type="file"
        className="sr-only"
        accept={IMAGE_TYPES.join(',')}
        multiple
        disabled={state.sending || state.pictures.length >= MOST_PICTURES}
        onChange={(event) => {
          void state.attach([...(event.target.files ?? [])]);
          event.target.value = '';
        }}
      />
    </label>
  );
}

export function PictureList({ state }: { state: Pictures }) {
  if (!state.pictures.length) return null;
  return (
    <ul className="sp-composer-pictures">
      {state.pictures.map((picture, at) => (
        <li key={picture.id}>
          <img src={picture.thumb_url} alt={`Зображення ${String(at + 1)}`} />
          <button
            type="button"
            aria-label={`Прибрати зображення ${String(at + 1)}`}
            onClick={() => {
              state.remove(picture.id);
            }}
          >
            <X aria-hidden="true" size={16} />
          </button>
        </li>
      ))}
    </ul>
  );
}
