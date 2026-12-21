import { BookOpen, X } from 'lucide-react';
import { useId, useRef, useState } from 'react';

import { useMe } from '@/features/auth/session';
import { UserBadge } from '@/features/economy/Cosmetics';
import { Avatar } from '@/features/shell/AppShell';
import { ApiError } from '@/shared/api/errors';

import { useCreatePost } from './social';

const LIMIT = 1000;

/**
 * Writing a post or a reply. The field grows with the text, Ctrl/⌘+Enter publishes, and the counter
 * appears only near the limit, so it does not nag while writing.
 */
export function Composer({
  parentId,
  replyTo,
  work,
  autoFocus = false,
  placeholder,
  onDone,
  onClearWork,
  workSlug,
  quote,
  onClearQuote,
  withTopic = false,
  submitLabel,
}: {
  parentId?: string;
  replyTo?: string;
  /** A work attached to the post, shown under the field. */
  work?: { slug: string; title: string } | null;
  autoFocus?: boolean;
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
}) {
  const me = useMe().data;
  const create = useCreatePost();
  const [text, setText] = useState('');
  const [topic, setTopic] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const left = LIMIT - text.length;
  const ready =
    text.trim().length > 0 &&
    left >= 0 &&
    !create.isPending &&
    (!withTopic || topic.trim().length > 0);

  const grow = () => {
    const el = field.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${String(Math.min(el.scrollHeight, 420))}px`;
  };

  const submit = () => {
    if (!ready) return;
    create.mutate(
      {
        body: text.trim(),
        ...(parentId ? { parent_id: parentId } : {}),
        ...(work ? { work_slug: work.slug } : workSlug ? { work_slug: workSlug } : {}),
        ...(quote ? { quote } : {}),
        ...(withTopic ? { topic: topic.trim() } : {}),
      },
      {
        onSuccess: () => {
          setText('');
          setTopic('');
          onClearQuote?.();
          requestAnimationFrame(grow);
          onDone?.();
        },
      },
    );
  };

  if (!me) return null;
  const error =
    create.error instanceof ApiError
      ? create.error.message
      : create.error
        ? 'Не вдалося надіслати.'
        : '';

  return (
    <form
      className="sp-composer"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <Avatar name={me.alias} appearance={me.appearance} />
      <div className="sp-composer-main">
        <span className="sp-composer-name">
          {me.alias}
          <UserBadge appearance={me.appearance} />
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
        <label htmlFor={id} className="sr-only">
          {replyTo ? `Відповідь для ${replyTo}` : 'Коментар'}
        </label>
        <textarea
          id={id}
          ref={field}
          className="writing-paper"
          rows={1}
          value={text}
          // eslint-disable-next-line jsx-a11y/no-autofocus
          autoFocus={autoFocus}
          maxLength={LIMIT + 200}
          placeholder={
            placeholder ?? (replyTo ? `Відповісти ${replyTo}…` : 'Твоє враження від тексту…')
          }
          onChange={(event) => {
            setText(event.target.value);
            grow();
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
              event.preventDefault();
              submit();
            }
          }}
        />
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
        {error ? (
          <p className="sp-composer-error" role="alert">
            {error}
          </p>
        ) : null}
        <div className="sp-composer-bar">
          {left < 100 ? (
            <span className={`sp-composer-left ${left < 0 ? 'is-over' : ''}`} aria-live="polite">
              {left}
            </span>
          ) : null}
          <button type="submit" className="sp-button" disabled={!ready}>
            {create.isPending
              ? 'Надсилаємо…'
              : (submitLabel ?? (replyTo ? 'Відповісти' : 'Надіслати'))}
          </button>
        </div>
      </div>
    </form>
  );
}
