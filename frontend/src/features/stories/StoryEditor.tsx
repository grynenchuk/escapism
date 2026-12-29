import './stories.css';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ImagePlus, Link2, Sparkles, Trash2, Type, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { useIsPremium } from '@/features/premium/api';
import { api, unwrap } from '@/shared/api/client';
import { SearchField } from '@/shared/components/SearchField';
import { searchTerm } from '@/shared/lib/search';

import {
  type Story,
  type StoryMedia,
  type StoryText,
  useSaveStory,
  useUploadStoryFile,
} from './api';
import { webAddress } from './link';
import { StoryCanvas, StoryGlow, type StoryWork } from './StoryStage';
import { TextLayer } from './TextLayer';

const BACKGROUNDS = [
  ['plum', 'Слива'],
  ['ink', 'Чорнило'],
  ['sea', 'Море'],
  ['sun', 'Захід'],
  ['rose', 'Троянда'],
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
  const premium = useIsPremium();
  const save = useSaveStory(story?.id);
  const upload = useUploadStoryFile();
  const [media, setMedia] = useState<StoryMedia | null>(story?.media ?? null);
  // Uploaded here and not yet published: thrown away if not used.
  const loose = useRef(new Set<string>());
  const [texts, setTexts] = useState<StoryText[]>(story?.texts ?? []);
  const [caption, setCaption] = useState(story?.caption ?? '');
  const [background, setBackground] = useState(story?.background ?? 'plum');
  const [work, setWork] = useState<StoryWork | null>(story?.work ?? null);
  const [link, setLink] = useState(story?.link ?? null);
  const address = link ? webAddress(link.url) : null;
  const behalf = story?.community ?? community;
  const content = Boolean(media ?? work ?? texts.length > 0);
  const ready =
    content &&
    texts.every((item) => item.text.trim()) &&
    // An empty field is no link; a wrong one has to be mended first.
    (!link?.url.trim() || address !== null);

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

  // Out of the page's own markup, as the viewer is: the preview must not take the page's styles.
  return createPortal(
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
              link: link && address ? { url: address, label: link.label.trim() } : null,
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
          <StoryGlow media={media} />
          <StoryCanvas
            media={media}
            texts={texts}
            link={link && address ? { url: address, label: link.label } : null}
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
          {!content && !caption && !address ? (
            <p className="st-empty">
              <Sparkles aria-hidden="true" size={28} />
              Тут з’явиться твоя історія
            </p>
          ) : null}
        </div>

        <div className="st-tools">
          <div className="st-add">
            <label className="st-secondary">
              <ImagePlus aria-hidden="true" size={20} />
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
                <Trash2 aria-hidden="true" size={20} /> Прибрати файл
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
                      font: 'classic',
                      align: 'center',
                    },
                  ]);
                }}
              >
                <Type aria-hidden="true" size={20} /> Додати текст
              </button>
            ) : null}
            {link ? null : (
              <button
                type="button"
                className="st-secondary"
                onClick={() => {
                  setLink({ url: '', label: '' });
                }}
              >
                <Link2 aria-hidden="true" size={20} /> Посилання
              </button>
            )}
          </div>
          <p className="st-note">Фото стискаються самі; відео MP4 або WebM до 15 МБ.</p>
          {upload.isError ? (
            <p className="st-error" role="alert">
              {upload.error.message}
            </p>
          ) : null}

          {texts.length > 0 ? (
            <p className="st-note">Перетягни текст на прев’ю, щоб поставити його на місце.</p>
          ) : null}
          {texts.map((item, index) => (
            <TextLayer
              key={index}
              index={index}
              item={item}
              onChange={(patch) => {
                change(index, patch);
              }}
              onRemove={() => {
                setTexts(texts.filter((_, at) => at !== index));
              }}
            />
          ))}

          {link ? (
            <fieldset className="st-layer">
              <legend>Посилання</legend>
              <input
                aria-label="Адреса посилання"
                placeholder="https://…"
                inputMode="url"
                autoCapitalize="none"
                maxLength={500}
                value={link.url}
                onChange={(event) => {
                  setLink({ ...link, url: event.target.value });
                }}
              />
              <input
                aria-label="Підпис кнопки"
                placeholder="Підпис кнопки (необов’язково)"
                maxLength={40}
                value={link.label}
                onChange={(event) => {
                  setLink({ ...link, label: event.target.value });
                }}
              />
              {link.url.trim() && !address ? (
                <p className="st-error" role="alert">
                  Це не схоже на адресу вебсторінки.
                </p>
              ) : null}
              {address && !content ? (
                <p className="st-note">До посилання додай фото, відео, текст або твір.</p>
              ) : null}
              <button
                type="button"
                className="st-secondary"
                onClick={() => {
                  setLink(null);
                }}
              >
                Прибрати посилання
              </button>
            </fieldset>
          ) : null}

          <fieldset className="st-swatches">
            <legend>Колір історії</legend>
            {BACKGROUNDS.map(([id, label]) => (
              <label key={id} className={`is-${id}`} title={label}>
                <input
                  type="radio"
                  className="sr-only"
                  name="st-background"
                  checked={background === id}
                  onChange={() => {
                    setBackground(id);
                  }}
                />
                <span className="sr-only">{label}</span>
              </label>
            ))}
          </fieldset>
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
            {story
              ? 'Строк історії не подовжується.'
              : `Історію буде видно ${premium && !behalf ? '48 годин' : '24 години'}.`}
          </p>
        </div>

        <div className="st-actions">
          {save.isError ? (
            <p className="st-error" role="alert">
              {save.error.message}
            </p>
          ) : null}
          <button type="button" className="st-secondary" onClick={close}>
            Скасувати
          </button>
          <button
            type="submit"
            className="st-primary"
            disabled={!ready || save.isPending || upload.isPending}
          >
            {story ? 'Зберегти' : 'Опублікувати'}
          </button>
        </div>
      </form>
    </dialog>,
    document.body,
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
    enabled: searchTerm(q) !== '',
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
      {searchTerm(q) !== '' ? (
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
