import { BookOpen, X } from 'lucide-react';
import { useId, useRef, useState } from 'react';

import { useMe } from '@/features/auth/session';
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
}: {
  parentId?: string;
  replyTo?: string;
  /** A work attached to the post, shown under the field. */
  work?: { slug: string; title: string } | null;
  autoFocus?: boolean;
  placeholder?: string | undefined;
  onDone?: () => void;
  onClearWork?: () => void;
}) {
  const me = useMe().data;
  const create = useCreatePost();
  const [text, setText] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const left = LIMIT - text.length;
  const ready = text.trim().length > 0 && left >= 0 && !create.isPending;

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
        ...(work ? { work_slug: work.slug } : {}),
      },
      {
        onSuccess: () => {
          setText('');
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
      <Avatar name={me.alias} />
      <div className="sp-composer-main">
        <span className="sp-composer-name">{me.alias}</span>
        <label htmlFor={id} className="sr-only">
          {replyTo ? `Відповідь для ${replyTo}` : 'Новий допис'}
        </label>
        <textarea
          id={id}
          ref={field}
          rows={1}
          value={text}
          // eslint-disable-next-line jsx-a11y/no-autofocus
          autoFocus={autoFocus}
          maxLength={LIMIT + 200}
          placeholder={placeholder ?? (replyTo ? `Відповісти ${replyTo}…` : 'Що нового?')}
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
            {create.isPending ? 'Публікуємо…' : replyTo ? 'Відповісти' : 'Опублікувати'}
          </button>
        </div>
      </div>
    </form>
  );
}
