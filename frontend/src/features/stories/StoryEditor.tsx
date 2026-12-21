import './stories.css';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ImagePlus, Trash2, Type, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { api, unwrap } from '@/shared/api/client';
import { SearchField } from '@/shared/components/SearchField';

import {
  type Story,
  type StoryMedia,
  type StoryText,
  useSaveStory,
  useUploadStoryFile,
} from './api';
import { StoryCanvas, type StoryWork } from './StoryStage';

const BACKGROUNDS = [
  ['plum', 'Слива'],
  ['ink', 'Чорнило'],
  ['sea', 'Море'],
  ['sun', 'Захід'],
  ['rose', 'Троянда'],
] as const;
const SIZES = [
  ['small', 'Малий'],
  ['medium', 'Середній'],
  ['large', 'Великий'],
] as const;

/**
 * Makes or changes a story. The stage is the preview: what stands there is what viewers will see.
 * `community` decides on whose behalf it is published, and is said at the top.
 */
export function StoryEditor({
  community,
  story,
  onClose,
}: {
  community?: { slug: string; name: string } | undefined;
  story?: Story | undefined;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const save = useSaveStory(story?.id);
  const upload = useUploadStoryFile();
  const [media, setMedia] = useState<StoryMedia | null>(story?.media ?? null);
  // Uploaded here and not yet published: thrown away if not used.
  const loose = useRef(new Set<string>());
  const [texts, setTexts] = useState<StoryText[]>(story?.texts ?? []);
  const [caption, setCaption] = useState(story?.caption ?? '');
  const [background, setBackground] = useState(story?.background ?? 'plum');
  const [work, setWork] = useState<StoryWork | null>(story?.work ?? null);
  const behalf = story?.community ?? community;
  const ready =
    texts.every((item) => item.text.trim()) && Boolean(media ?? work ?? texts.length > 0);

  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
  }, []);

  const discard = (keep?: string) => {
    for (const id of loose.current)
      if (id !== keep) {
        loose.current.delete(id);
        void api.DELETE('/api/v1/media/{media_id}', { params: { path: { media_id: id } } });
      }
  };
  const close = () => {
    discard();
    onClose();
  };
  const change = (index: number, patch: Partial<StoryText>) => {
    setTexts((current) => current.map((item, at) => (at === index ? { ...item, ...patch } : item)));
  };

  return (
    <dialog
      ref={ref}
      className="st-editor"
      aria-label={story ? 'Редагувати історію' : 'Нова історія'}
      onClose={close}
    >
      <header>
        <div>
          <h2>{story ? 'Редагувати історію' : 'Нова історія'}</h2>
          <p>{behalf ? `Від імені спільноти «${behalf.name}»` : 'Від твого імені'}</p>
        </div>
        <button type="button" aria-label="Закрити" onClick={close}>
          <X aria-hidden="true" size={20} />
        </button>
      </header>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate(
            {
              community_slug: story ? null : (community?.slug ?? null),
              work_slug: work?.slug ?? null,
              media_id: media?.id ?? null,
              caption,
              texts,
              background,
            },
            {
              onSuccess: () => {
                if (media) loose.current.delete(media.id);
                discard();
                onClose();
              },
            },
          );
        }}
      >
        <div
          className={`st-preview-stage is-${background}`}
          role="group"
          aria-label="Попередній перегляд"
        >
          <StoryCanvas
            media={media}
            texts={texts}
            onMove={(index, x, y) => {
              change(index, { x, y });
            }}
          >
            {work ? (
              <p className="st-work">
                <strong>{work.title}</strong>
                <small>{work.author.alias}</small>
              </p>
            ) : null}
            {caption ? <p className="st-caption">{caption}</p> : null}
          </StoryCanvas>
        </div>

        <div className="st-tools">
          <div className="st-row">
            <label className="st-secondary">
              <ImagePlus aria-hidden="true" size={16} />
              {upload.isPending ? 'Завантажуємо…' : media ? 'Замінити файл' : 'Фото або відео'}
              <input
                type="file"
                className="sr-only"
                accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
                disabled={upload.isPending}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = '';
                  if (!file) return;
                  upload.mutate(file, {
                    onSuccess: (saved) => {
                      loose.current.add(saved.id);
                      discard(saved.id);
                      setMedia({
                        id: saved.id,
                        url: saved.url,
                        content_type: saved.content_type,
                      });
                    },
                  });
                }}
              />
            </label>
            {media ? (
              <button
                type="button"
                className="st-secondary"
                onClick={() => {
                  setMedia(null);
                  discard();
                }}
              >
                Прибрати файл
              </button>
            ) : null}
            {texts.length < 8 ? (
              <button
                type="button"
                className="st-secondary"
                onClick={() => {
                  setTexts([
                    ...texts,
                    {
                      text: 'Твій текст',
                      x: 50,
                      y: 20 + 8 * texts.length,
                      size: 'medium',
                      color: '#ffffff',
                      plate: false,
                    },
                  ]);
                }}
              >
                <Type aria-hidden="true" size={16} /> Додати текст
              </button>
            ) : null}
          </div>
          <p className="st-note">Фото стискаються самі; відео MP4 або WebM до 15 МБ.</p>
          {upload.isError ? (
            <p className="st-error" role="alert">
              {upload.error.message}
            </p>
          ) : null}

          {texts.map((item, index) => (
            <fieldset key={index} className="st-layer">
              <legend>Текст {index + 1}</legend>
              <input
                aria-label={`Текст ${String(index + 1)}`}
                maxLength={200}
                value={item.text}
                onChange={(event) => {
                  change(index, { text: event.target.value });
                }}
              />
              <div className="st-row">
                <select
                  aria-label="Розмір"
                  value={item.size}
                  onChange={(event) => {
                    change(index, { size: event.target.value as 'medium' });
                  }}
                >
                  {SIZES.map(([id, label]) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
                <input
                  type="color"
                  aria-label="Колір"
                  value={item.color}
                  onChange={(event) => {
                    change(index, { color: event.target.value });
                  }}
                />
                <label className="st-check">
                  <input
                    type="checkbox"
                    checked={item.plate}
                    onChange={(event) => {
                      change(index, { plate: event.target.checked });
                    }}
                  />
                  Тло під текстом
                </label>
                <button
                  type="button"
                  aria-label={`Прибрати текст ${String(index + 1)}`}
                  onClick={() => {
                    setTexts(texts.filter((_, at) => at !== index));
                  }}
                >
                  <Trash2 aria-hidden="true" size={16} />
                </button>
              </div>
              {(['x', 'y'] as const).map((axis) => (
                <label key={axis} className="st-check">
                  {axis === 'x' ? 'Ліворуч — праворуч' : 'Вгору — вниз'}
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={item[axis]}
                    onChange={(event) => {
                      change(index, { [axis]: Number(event.target.value) });
                    }}
                  />
                </label>
              ))}
            </fieldset>
          ))}

          <label>
            Колір історії
            <select
              value={background}
              onChange={(event) => {
                setBackground(event.target.value as 'plum');
              }}
            >
              {BACKGROUNDS.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <WorkPicker work={work} onPick={setWork} />
          <label>
            Підпис
            <textarea
              rows={2}
              maxLength={240}
              value={caption}
              onChange={(event) => {
                setCaption(event.target.value);
              }}
            />
          </label>
          <p className="st-note">
            {story ? 'Строк історії не подовжується.' : 'Історію буде видно 24 години.'}
          </p>
          {save.isError ? (
            <p className="st-error" role="alert">
              {save.error.message}
            </p>
          ) : null}
          <div className="st-row">
            <button
              type="submit"
              className="st-primary"
              disabled={!ready || save.isPending || upload.isPending}
            >
              {story ? 'Зберегти' : 'Опублікувати'}
            </button>
            <button type="button" className="st-secondary" onClick={close}>
              Скасувати
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}

function WorkPicker({
  work,
  onPick,
}: {
  work: StoryWork | null;
  onPick: (work: StoryWork | null) => void;
}) {
  const [q, setQ] = useState('');
  const found = useQuery({
    queryKey: ['catalogue', 'story-picker', q.trim()],
    queryFn: () =>
      unwrap(api.GET('/api/v1/works', { params: { query: { q: q.trim(), limit: 6 } } })),
    placeholderData: keepPreviousData,
    enabled: q.trim().length > 1,
  });
  if (work)
    return (
      <div className="st-row">
        <span>Твір: «{work.title}»</span>
        <button
          type="button"
          className="st-secondary"
          onClick={() => {
            onPick(null);
          }}
        >
          Прибрати твір
        </button>
      </div>
    );
  return (
    <div className="st-picker">
      <SearchField
        label="Додати твір"
        placeholder="Додати опублікований твір"
        value={q}
        onChange={setQ}
      />
      {q.trim().length > 1 ? (
        <ul>
          {found.data?.items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => {
                  onPick(item);
                  setQ('');
                }}
              >
                {item.title} · {item.author.alias}
              </button>
            </li>
          ))}
          {found.data?.items.length === 0 ? <li>Нічого не знайшли.</li> : null}
        </ul>
      ) : null}
    </div>
  );
}
