import './message-item.css';

import { Check, Pencil, Reply, Send, Smile, X } from 'lucide-react';
import { type RefObject, useEffect, useId, useLayoutEffect, useState } from 'react';
import { FormatBar } from '@/shared/components/FormatBar';
import { plain } from '@/shared/lib/rich';

import { MentionList, useMentions } from './mentions';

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

/** The field grows with its text, up to a few lines. */
function grow(el: HTMLTextAreaElement, filled: boolean) {
  el.style.height = 'auto';
  if (filled) el.style.height = `${String(Math.min(el.scrollHeight + 2, 160))}px`;
}

/** Taps on the buttons around the field must not close the phone's keyboard. */
const keepFocus = (event: { preventDefault: () => void }) => {
  event.preventDefault();
};

/** The field of a chat: whom one is answering or what is being changed, emoji, and the send button. */
export function ChatComposer({
  field,
  answering,
  onStopAnswering,
  editing,
  onStopEditing,
  onSave,
  onEditLast,
  placeholder = 'Повідомлення…',
  community,
  busy,
  onSend,
}: {
  field: RefObject<HTMLTextAreaElement | null>;
  answering: string | undefined;
  onStopAnswering: () => void;
  /** The message being changed; the field holds its text until it is saved or left. */
  editing: { id: string; body: string } | null;
  onStopEditing: () => void;
  onSave: (body: string, done: () => void) => void;
  /** Arrow up in an empty field, as in most messengers. */
  onEditLast: () => void;
  placeholder?: string;
  /** In a community's chat, @ suggests its members. */
  community?: string;
  busy: boolean;
  /** Calls `done` once the message is accepted, so a failed one stays in the field. */
  onSend: (body: string, done: () => void) => void;
}) {
  const id = useId();
  const [text, setText] = useState('');
  const [change, setChange] = useState<{ id: string; text: string } | null>(null);
  const [emoji, setEmoji] = useState(false);
  const value = editing ? (change?.id === editing.id ? change.text : editing.body) : text;

  const write = (next: string) => {
    if (editing) setChange({ id: editing.id, text: next.slice(0, 2000) });
    else setText(next.slice(0, 2000));
  };

  const mentions = useMentions({ field, value, write, community });

  useLayoutEffect(() => {
    if (field.current) grow(field.current, value !== '');
  }, [field, value]);

  const editingId = editing?.id;
  useEffect(() => {
    const el = field.current;
    if (!editingId || !el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [field, editingId]);

  const stopEditing = () => {
    setChange(null);
    onStopEditing();
  };

  const submit = () => {
    const body = value.trim();
    if (!body || busy) return;
    if (editing) {
      if (body === editing.body) stopEditing();
      else onSave(body, stopEditing);
    } else {
      onSend(body, () => {
        setText('');
        setEmoji(false);
      });
    }
    field.current?.focus();
  };

  return (
    <div className="msg-foot">
      {editing ? (
        <div className="msg-answering">
          <Pencil aria-hidden="true" size={16} />
          <span>
            <b>Редагування</b> {plain(editing.body)}
          </span>
          <button type="button" aria-label="Скасувати редагування" onClick={stopEditing}>
            <X aria-hidden="true" size={18} />
          </button>
        </div>
      ) : answering !== undefined ? (
        <div className="msg-answering">
          <Reply aria-hidden="true" size={16} />
          <span>
            <b>Відповідь</b> {plain(answering)}
          </span>
          <button type="button" aria-label="Не відповідати" onClick={onStopAnswering}>
            <X aria-hidden="true" size={18} />
          </button>
        </div>
      ) : null}
      {emoji ? (
        <div className="msg-emoji" role="group" aria-label="Вставити смайлик">
          {EMOJI.map((sign) => (
            <button
              key={sign}
              type="button"
              onPointerDown={keepFocus}
              onClick={() => {
                write(value + sign);
              }}
            >
              {sign}
            </button>
          ))}
        </div>
      ) : null}
      <MentionList mentions={mentions} />
      <FormatBar field={field} onChange={write} />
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
          onPointerDown={keepFocus}
          onClick={() => {
            setEmoji(!emoji);
          }}
        >
          <Smile aria-hidden="true" size={22} />
        </button>
        <label htmlFor={id} className="sr-only">
          {editing ? 'Редагувати повідомлення' : 'Повідомлення'}
        </label>
        <textarea
          id={id}
          ref={field}
          rows={1}
          value={value}
          maxLength={2000}
          enterKeyHint="send"
          placeholder={placeholder}
          onChange={(event) => {
            write(event.target.value);
            mentions.track(event.target);
          }}
          onSelect={(event) => {
            mentions.track(event.currentTarget);
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (mentions.onKeyDown(event)) return;
            if (event.key === 'Escape') {
              if (emoji) setEmoji(false);
              else if (editing) stopEditing();
              else onStopAnswering();
              return;
            }
            if (event.key === 'ArrowUp' && !value && !editing) {
              event.preventDefault();
              onEditLast();
              return;
            }
            // Enter sends with a keyboard; on touch screens Enter is a new line and the button sends.
            const touch = window.matchMedia('(pointer: coarse)').matches;
            if (event.key === 'Enter' && !event.shiftKey && !touch) {
              event.preventDefault();
              submit();
            }
          }}
        />
        <button
          type="submit"
          className="msg-send"
          aria-label={editing ? 'Зберегти' : 'Надіслати'}
          disabled={!value.trim() || busy}
          onPointerDown={keepFocus}
        >
          {editing ? <Check aria-hidden="true" size={20} /> : <Send aria-hidden="true" size={19} />}
        </button>
      </form>
      <p className="msg-keys">
        Enter — надіслати · Shift+Enter — новий рядок · ↑ — змінити останнє · @ — згадати людину ·
        виділи слова, щоб оформити
      </p>
    </div>
  );
}
