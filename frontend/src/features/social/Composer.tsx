import { BookOpen, Eye, ImagePlus, Link2, Mic, PenLine, X } from 'lucide-react';
import { useId, useRef, useState } from 'react';

import { useMe } from '@/features/auth/session';
import { UserBadge } from '@/features/economy/Cosmetics';
import { Avatar } from '@/features/shell/AppShell';
import { ApiError } from '@/shared/api/errors';
import { hrefOf, readLength } from '@/shared/lib/rich';
import { IMAGE_TYPES, shrinkImage } from '@/shared/lib/shrinkImage';
import { MentionList, useMentions } from '@/features/inbox/mentions';
import { FormatBar } from '@/shared/components/FormatBar';
import { RichField, type RichFieldElement } from '@/shared/components/RichField';
import { RichText } from '@/shared/components/RichText';

import {
  type Media,
  type PostInput,
  type Space,
  useCreatePost,
  useDeleteMedia,
  useSendComment,
  useUploadMedia,
} from './social';
import { type PostVoice, VoiceCard } from './VoiceCard';
import { VoiceMaker } from './VoiceMaker';

const LIMIT = 1000;
/** Inside a community or an event a post may be longer. */
const LONG_LIMIT = 5000;
/** What the server stores at most, the addresses behind links included. */
const STORED_LIMIT = 5000;
const MOST_PICTURES = 10;

type Mode = 'published' | 'draft' | 'scheduled';

/**
 * Writing a post or a reply. The field grows with the text, Ctrl/⌘+Enter publishes, and the counter
 * appears only near the limit, so it does not nag while writing.
 */
export function Composer({
  parentId,
  replyTo,
  work,
  autoFocus = false,
  initialText = '',
  placeholder,
  onDone,
  onClearWork,
  workSlug,
  quote,
  onClearQuote,
  withTopic = false,
  submitLabel,
  space,
  canAnnounce = false,
  long = false,
}: {
  parentId?: string;
  replyTo?: string;
  /** A work attached to the post, shown under the field. */
  work?: { slug: string; title: string } | null;
  autoFocus?: boolean;
  /** What the field starts with: the handle of the person being answered. */
  initialText?: string;
  placeholder?: string | undefined;
  onDone?: () => void;
  onClearWork?: () => void;
  /** The work this comment belongs to, sent without showing it (the page is the work). */
  workSlug?: string | undefined;
  /** Lines of the work the comment is about. */
  quote?: string | null | undefined;
  onClearQuote?: (() => void) | undefined;
  /** Ask for a topic: a discussion of a literary subject rather than one work. */
  withTopic?: boolean;
  submitLabel?: string;
  /** A new post of a community or an event: pictures, a link, drafts and a later time. */
  space?: Space | undefined;
  /** The writer may make the post an announcement. */
  canAnnounce?: boolean;
  /** A reply inside a community or an event. */
  long?: boolean;
}) {
  const me = useMe().data;
  const create = useCreatePost();
  const comment = useSendComment();
  const [text, setText] = useState(initialText);
  const [topic, setTopic] = useState('');
  const [title, setTitle] = useState('');
  const [link, setLink] = useState('');
  const [linking, setLinking] = useState(false);
  const [announce, setAnnounce] = useState(false);
  const [mode, setMode] = useState<Mode>('published');
  const [when, setWhen] = useState('');
  const [pictures, setPictures] = useState<Media[]>([]);
  const [problem, setProblem] = useState('');
  const [voicing, setVoicing] = useState(false);
  const [voice, setVoice] = useState<PostVoice | null>(null);
  const [recording, setRecording] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [sending, setSending] = useState(false);
  const upload = useUploadMedia();
  const drop = useDeleteMedia();
  const field = useRef<RichFieldElement>(null);
  const id = useId();
  const mentions = useMentions({ field, value: text, write: setText });
  const limit = space || long ? LONG_LIMIT : LIMIT;
  // In the common feed the address behind a link's words takes no room.
  const length = space || long ? text.length : readLength(text);
  const left = Math.min(limit - length, STORED_LIMIT - text.length);
  // A picture or a link is enough for a post of a community or an event.
  const something =
    text.trim().length > 0 ||
    voice !== null ||
    (space !== undefined && (pictures.length > 0 || link.trim().length > 0));
  const ready =
    something &&
    left >= 0 &&
    !create.isPending &&
    !sending &&
    !recording &&
    (mode !== 'scheduled' || when !== '') &&
    (!withTopic || topic.trim().length > 0);

  const attach = async (files: File[]) => {
    setProblem('');
    setSending(true);
    try {
      // One at a time: the pictures keep the order they were picked in.
      for (const file of files.slice(0, MOST_PICTURES - pictures.length)) {
        const media = await upload.mutateAsync(await shrinkImage(file));
        setPictures((now) => [...now, media]);
      }
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'Зображення не прийнято.');
    } finally {
      setSending(false);
    }
  };

  const placed = (): Partial<PostInput> =>
    space
      ? {
          [space.kind]: space.slug,
          kind: announce ? 'announcement' : 'post',
          status: mode,
          ...(announce && title.trim() ? { title: title.trim() } : {}),
          ...(link.trim() ? { link_url: hrefOf(link.trim()) } : {}),
          ...(pictures.length ? { media_ids: pictures.map((picture) => picture.id) } : {}),
          ...(mode === 'scheduled' ? { publish_at: new Date(when).toISOString() } : {}),
        }
      : {};

  const clear = () => {
    setText('');
    setTopic('');
    setTitle('');
    setLink('');
    setLinking(false);
    setAnnounce(false);
    setMode('published');
    setWhen('');
    setPictures([]);
    setVoice(null);
    setVoicing(false);
    setPreviewing(false);
    onClearQuote?.();
    onDone?.();
  };

  const submit = () => {
    if (!ready) return;
    const post = {
      body: text.trim(),
      ...(parentId ? { parent_id: parentId } : {}),
      ...(work ? { work_slug: work.slug } : workSlug ? { work_slug: workSlug } : {}),
      ...(quote ? { quote } : {}),
      ...(withTopic ? { topic: topic.trim() } : {}),
      ...(voice
        ? {
            voice: {
              media_id: voice.id,
              seconds: voice.seconds,
              wave: voice.wave,
              caption: voice.caption.trim(),
            },
          }
        : {}),
      ...placed(),
    };
    // A comment appears in its thread at once; whatever has more to it waits for the server.
    if ((parentId ?? workSlug) && !space && !withTopic) {
      comment.mutate(post);
      clear();
    } else create.mutate(post, { onSuccess: clear });
  };

  if (!me) return null;
  const error =
    create.error instanceof ApiError
      ? create.error.message
      : create.error
        ? 'Не вдалося надіслати.'
        : '';

  const voiceButton =
    (space !== undefined || withTopic) && !voicing ? (
      <button
        type="button"
        className="sp-composer-tool sp-composer-look"
        title="Прочитати вголос"
        aria-label="Додати голос"
        onClick={() => {
          setPreviewing(false);
          setVoicing(true);
        }}
      >
        <Mic aria-hidden="true" size={19} /> Голос
      </button>
    ) : null;

  return (
    <form
      className={`sp-composer ${space ? 'is-space' : ''}`}
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <Avatar name={me.alias} appearance={me.appearance} />
      {/* The chosen writing paper is the whole sheet, tools included, not a strip under the words. */}
      <div className="sp-composer-main writing-paper">
        <span className="sp-composer-name">
          {me.alias}
          <UserBadge
            appearance={me.premium_until ? { ...me.appearance, premium: '1' } : me.appearance}
          />
        </span>
        {withTopic ? (
          <>
            <label htmlFor={`${id}-topic`} className="sr-only">
              Тема обговорення
            </label>
            <input
              id={`${id}-topic`}
              className="sp-composer-topic"
              value={topic}
              maxLength={120}
              placeholder="Тема: наприклад, «Образ дороги в сучасній поезії»"
              onChange={(event) => {
                setTopic(event.target.value);
              }}
            />
          </>
        ) : null}
        {quote ? (
          <div className="sp-composer-quote">
            <blockquote className="sp-quote">{quote}</blockquote>
            {onClearQuote ? (
              <button type="button" aria-label="Прибрати фрагмент" onClick={onClearQuote}>
                <X aria-hidden="true" size={16} />
              </button>
            ) : null}
          </div>
        ) : null}
        {announce ? (
          <input
            className="sp-composer-topic"
            aria-label="Заголовок оголошення"
            placeholder="Заголовок (необовʼязково)"
            value={title}
            maxLength={200}
            onChange={(event) => {
              setTitle(event.target.value);
            }}
          />
        ) : null}
        {previewing ? null : (
          <FormatBar
            field={field}
            // Comments and replies stay bare: there the bar comes up only by selected words.
            always={Boolean(space) || withTopic}
            links
            // A new post or a new discussion, never a comment or a reply.
            ornaments={Boolean(space) || withTopic}
            onChange={setText}
          />
        )}
        <RichField
          field={field}
          value={text}
          aria-label={replyTo ? `Відповідь для ${replyTo}` : space ? 'Допис' : 'Коментар'}
          // eslint-disable-next-line jsx-a11y/no-autofocus
          autoFocus={autoFocus}
          maxLength={STORED_LIMIT + 200}
          hidden={previewing}
          placeholder={
            placeholder ?? (replyTo ? `Відповісти ${replyTo}…` : 'Твоє враження від тексту…')
          }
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
              submit();
            }
          }}
        />
        <MentionList mentions={mentions} />
        {previewing ? (
          <section
            className="sp-composer-preview"
            aria-label="Перегляд допису"
            // A link followed from here would lose what is being written.
            onClickCapture={(event) => {
              if ((event.target as Element).closest('a')) event.preventDefault();
            }}
          >
            {announce && title.trim() ? <h3 className="sp-post-title">{title.trim()}</h3> : null}
            {pictures.length ? (
              <ul className="sp-post-media">
                {pictures.map((picture, at) => (
                  <li key={picture.id}>
                    <img src={picture.thumb_url} alt={`Зображення ${String(at + 1)}`} />
                  </li>
                ))}
              </ul>
            ) : null}
            {text.trim() ? (
              <p className="sp-post-body">
                <RichText text={text.trim()} mentions tags />
              </p>
            ) : null}
            {voice ? <VoiceCard voice={voice} author={me.alias} /> : null}
          </section>
        ) : null}
        {work ? (
          <div className="sp-composer-work">
            <BookOpen aria-hidden="true" size={16} />
            <span>{work.title}</span>
            {onClearWork ? (
              <button type="button" aria-label="Прибрати твір" onClick={onClearWork}>
                <X aria-hidden="true" size={16} />
              </button>
            ) : null}
          </div>
        ) : null}
        {pictures.length && !previewing ? (
          <ul className="sp-composer-pictures">
            {pictures.map((picture, at) => (
              <li key={picture.id}>
                <img src={picture.thumb_url} alt={`Зображення ${String(at + 1)}`} />
                <button
                  type="button"
                  aria-label={`Прибрати зображення ${String(at + 1)}`}
                  onClick={() => {
                    drop.mutate(picture.id);
                    setPictures((now) => now.filter((item) => item.id !== picture.id));
                  }}
                >
                  <X aria-hidden="true" size={16} />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {voicing && !previewing ? (
          <VoiceMaker
            voice={voice}
            author={me.alias}
            onChange={setVoice}
            onBusy={setRecording}
            onClose={() => {
              setVoicing(false);
            }}
          />
        ) : null}
        {space && linking ? (
          <div className="sp-composer-extras">
            <input
              type="text"
              inputMode="url"
              autoComplete="url"
              maxLength={490}
              aria-label="Посилання"
              placeholder="Встав адресу: example.com/сторінка"
              // eslint-disable-next-line jsx-a11y/no-autofocus
              autoFocus
              value={link}
              onChange={(event) => {
                setLink(event.target.value);
              }}
            />
          </div>
        ) : null}
        {space && mode === 'scheduled' ? (
          <div className="sp-composer-extras">
            <input
              type="datetime-local"
              aria-label="Час публікації"
              value={when}
              onChange={(event) => {
                setWhen(event.target.value);
              }}
            />
          </div>
        ) : null}
        {error || problem ? (
          <p className="sp-composer-error" role="alert">
            {error || problem}
          </p>
        ) : null}
        <div className="sp-composer-bar">
          {space ? (
            <div className="sp-composer-tools">
              <label className="sp-composer-tool" title="Додати зображення">
                <ImagePlus aria-hidden="true" size={19} />
                <span className={sending ? '' : 'sr-only'}>
                  {sending ? 'Завантажуємо…' : 'Додати зображення'}
                </span>
                <input
                  type="file"
                  className="sr-only"
                  accept={IMAGE_TYPES.join(',')}
                  multiple
                  disabled={sending || pictures.length >= MOST_PICTURES}
                  onChange={(event) => {
                    void attach([...(event.target.files ?? [])]);
                    event.target.value = '';
                  }}
                />
              </label>
              {voiceButton}
              <button
                type="button"
                className="sp-composer-tool"
                title="Додати посилання"
                aria-label="Посилання до допису"
                aria-expanded={linking}
                onClick={() => {
                  setLinking(!linking);
                  setLink('');
                }}
              >
                <Link2 aria-hidden="true" size={19} />
              </button>
              {canAnnounce ? (
                <label className="sp-composer-check">
                  <input
                    type="checkbox"
                    checked={announce}
                    onChange={(event) => {
                      setAnnounce(event.target.checked);
                    }}
                  />
                  Оголошення
                </label>
              ) : null}
              <select
                aria-label="Коли опублікувати"
                value={mode}
                onChange={(event) => {
                  setMode(event.target.value as Mode);
                }}
              >
                <option value="published">Зараз</option>
                <option value="scheduled">Пізніше</option>
                <option value="draft">Чернетка</option>
              </select>
            </div>
          ) : null}
          {space ? null : voiceButton}
          {(something || previewing) && !recording ? (
            <button
              type="button"
              className="sp-composer-tool sp-composer-look"
              aria-pressed={previewing}
              onClick={() => {
                setPreviewing(!previewing);
              }}
            >
              {previewing ? (
                <PenLine aria-hidden="true" size={17} />
              ) : (
                <Eye aria-hidden="true" size={17} />
              )}
              {previewing ? 'Редагувати' : 'Перегляд'}
            </button>
          ) : null}
          {left < 100 ? (
            <span className={`sp-composer-left ${left < 0 ? 'is-over' : ''}`} aria-live="polite">
              {left}
            </span>
          ) : null}
          <button type="submit" className="sp-button" disabled={!ready}>
            {create.isPending
              ? 'Надсилаємо…'
              : mode === 'draft'
                ? 'Зберегти чернетку'
                : mode === 'scheduled'
                  ? 'Запланувати'
                  : (submitLabel ?? (replyTo ? 'Відповісти' : 'Надіслати'))}
          </button>
        </div>
      </div>
    </form>
  );
}
