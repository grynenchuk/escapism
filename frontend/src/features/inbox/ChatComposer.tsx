import './message-item.css';

import { Send, Smile, X } from 'lucide-react';
import { type RefObject, useId, useState } from 'react';

const EMOJI = [
  '😊',
  '😂',
  '🥹',
  '😍',
  '🤔',
  '😢',
  '😮',
  '👍',
  '👏',
  '🙏',
  '❤️',
  '🔥',
  '✨',
  '🌿',
  '📚',
  '✍️',
];

/** The field of a chat: whom one is answering, emoji to drop in, and the send button. */
export function ChatComposer({
  field,
  answering,
  onStopAnswering,
  busy,
  onSend,
}: {
  field: RefObject<HTMLTextAreaElement | null>;
  answering: string | undefined;
  onStopAnswering: () => void;
  busy: boolean;
  /** Calls `done` once the message is accepted, so a failed one stays in the field. */
  onSend: (body: string, done: () => void) => void;
}) {
  const id = useId();
  const [text, setText] = useState('');
  const [emoji, setEmoji] = useState(false);

  const submit = () => {
    const body = text.trim();
    if (!body || busy) return;
    onSend(body, () => {
      setText('');
      setEmoji(false);
      if (field.current) field.current.style.height = 'auto';
    });
    field.current?.focus();
  };

  return (
    <>
      {answering !== undefined ? (
        <div className="msg-answering">
          <span>Відповідь на: {answering}</span>
          <button type="button" aria-label="Не відповідати" onClick={onStopAnswering}>
            <X aria-hidden="true" size={16} />
          </button>
        </div>
      ) : null}
      {emoji ? (
        <div className="msg-emoji" role="group" aria-label="Вставити смайлик">
          {EMOJI.map((sign) => (
            <button
              key={sign}
              type="button"
              onClick={() => {
                setText((current) => (current + sign).slice(0, 2000));
                field.current?.focus();
              }}
            >
              {sign}
            </button>
          ))}
        </div>
      ) : null}
      <form
        className="msg-compose"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <button
          type="button"
          className="msg-emoji-toggle"
          aria-label="Смайлики"
          aria-expanded={emoji}
          onClick={() => {
            setEmoji(!emoji);
          }}
        >
          <Smile aria-hidden="true" size={20} />
        </button>
        <label htmlFor={id} className="sr-only">
          Повідомлення
        </label>
        <textarea
          id={id}
          ref={field}
          rows={1}
          value={text}
          maxLength={2000}
          enterKeyHint="send"
          placeholder="Повідомлення…"
          onChange={(event) => {
            setText(event.target.value);
            event.target.style.height = 'auto';
            event.target.style.height = `${String(Math.min(event.target.scrollHeight, 160))}px`;
          }}
          onKeyDown={(event) => {
            // Enter sends with a keyboard; on touch screens Enter is a new line and the button sends.
            const touch = window.matchMedia('(pointer: coarse)').matches;
            if (
              event.key === 'Enter' &&
              !event.shiftKey &&
              !touch &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault();
              submit();
            }
          }}
        />
        <button
          type="submit"
          className="msg-send"
          aria-label="Надіслати"
          disabled={!text.trim() || busy}
        >
          <Send aria-hidden="true" size={19} />
        </button>
      </form>
    </>
  );
}
