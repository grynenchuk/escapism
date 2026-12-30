import './message-item.css';
import './attachment.css';

import { Check, ImagePlus, Mic, Pencil, Reply, Send, Smile, Trash2, X } from 'lucide-react';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { FormatBar } from '@/shared/components/FormatBar';
import { RichField, type RichFieldElement } from '@/shared/components/RichField';
import { plain } from '@/shared/lib/rich';
import { IMAGE_TYPES, shrinkImage } from '@/shared/lib/shrinkImage';

import { duration } from './Attachment';
import { MentionList, useMentions } from './mentions';
import { inLine } from './postLink';
import { useVoiceRecorder } from './useVoiceRecorder';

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

const stay = (event: { preventDefault: () => void }) => {
  event.preventDefault();
};
/**
 * Taps on the buttons around the field must not close the phone's keyboard. Safari moves the focus on
 * `mousedown` whatever became of `pointerdown`; the buttons then slid from under the finger with the
 * keyboard, and every other tap was lost.
 */
const keepFocus = { onPointerDown: stay, onMouseDown: stay };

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
  onSendFile,
}: {
  field: RefObject<RichFieldElement | null>;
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
  /** Calls `done` once the message is in the thread, on its way or accepted, and the field is free. */
  onSend: (body: string, done: () => void) => void;
  /** Where pictures and voice messages can be sent: a recording has its length, a picture a preview. */
  onSendFile?: (
    file: File,
    body: string,
    about: { seconds?: number | undefined; preview?: string },
    done: () => void,
  ) => void;
}) {
  const [text, setText] = useState('');
  const [change, setChange] = useState<{ id: string; text: string } | null>(null);
  const [emoji, setEmoji] = useState(false);
  const value = editing ? (change?.id === editing.id ? change.text : editing.body) : text;
  const [picture, setPicture] = useState<{ file: File; preview: string } | null>(null);
  const [refused, setRefused] = useState('');
  const chooser = useRef<HTMLInputElement>(null);
  const foot = useRef<HTMLDivElement>(null);
  const voice = useVoiceRecorder();
  const files = editing ? undefined : onSendFile;
  const chosen = files ? picture : null;

  const choose = async (file: File) => {
    setRefused('');
    try {
      const small = await shrinkImage(file);
      // A data address: the site's security policy does not let pages show `blob:` ones.
      const preview = await new Promise<string>((done, fail) => {
        const reader = new FileReader();
        reader.onload = () => {
          done(reader.result as string);
        };
        reader.onerror = () => {
          fail(new Error('Не вдалося прочитати файл.'));
        };
        reader.readAsDataURL(small);
      });
      setPicture({ file: small, preview });
      field.current?.focus();
    } catch (error) {
      setRefused(error instanceof Error ? error.message : 'Не вдалося прочитати файл.');
    }
  };

  const sendVoice = async () => {
    if (busy || !files) return;
    const made = await voice.finish();
    // The words being typed stay in the field: a recording is sent by itself.
    if (made) files(made.file, '', { seconds: made.seconds }, voice.discard);
  };

  const write = (next: string) => {
    if (editing) setChange({ id: editing.id, text: next.slice(0, 2000) });
    else setText(next.slice(0, 2000));
  };

  const mentions = useMentions({ field, value, write, community });

  // A tap anywhere else puts the emoji away. On `click`: sooner, the page would move under the finger.
  useEffect(() => {
    if (!emoji) return;
    const elsewhere = (event: MouseEvent) => {
      if (!foot.current?.contains(event.target as Node)) setEmoji(false);
    };
    document.addEventListener('click', elsewhere, true);
    return () => {
      document.removeEventListener('click', elsewhere, true);
    };
  }, [emoji]);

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
    if ((!body && !chosen) || busy) return;
    if (editing) {
      if (body === editing.body) stopEditing();
      else onSave(body, stopEditing);
    } else {
      const sent = () => {
        setText('');
        setEmoji(false);
        setPicture(null);
      };
      if (chosen && files) files(chosen.file, body, { preview: chosen.preview }, sent);
      else onSend(body, sent);
    }
    field.current?.focus();
  };

  return (
    <div className="msg-foot" ref={foot}>
      {editing ? (
        <div className="msg-answering">
          <Pencil aria-hidden="true" size={16} />
          <span>
            <b>Редагування</b> {inLine(plain(editing.body))}
          </span>
          <button type="button" aria-label="Скасувати редагування" onClick={stopEditing}>
            <X aria-hidden="true" size={18} />
          </button>
        </div>
      ) : answering !== undefined ? (
        <div className="msg-answering">
          <Reply aria-hidden="true" size={16} />
          <span>
            <b>Відповідь</b> {inLine(plain(answering))}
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
              {...keepFocus}
              onClick={() => {
                write(value + sign);
              }}
            >
              {sign}
            </button>
          ))}
        </div>
      ) : null}
      {chosen ? (
        <div className="msg-chosen">
          <img src={chosen.preview} alt="Вибране фото" />
          <span>Фото буде надіслано з підписом із поля</span>
          <button
            type="button"
            className="msg-emoji-toggle"
            aria-label="Прибрати фото"
            onClick={() => {
              setPicture(null);
            }}
          >
            <X aria-hidden="true" size={18} />
          </button>
        </div>
      ) : null}
      {refused || voice.error ? (
        <p className="msg-failed" role="alert">
          {refused || voice.error}
        </p>
      ) : null}
      <MentionList mentions={mentions} />
      <form
        className="msg-compose"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        {voice.active && files ? (
          <>
            <button
              type="button"
              className="msg-emoji-toggle"
              aria-label="Скасувати запис"
              onClick={voice.discard}
            >
              <Trash2 aria-hidden="true" size={20} />
            </button>
            <span className="msg-recording" role="status">
              <i aria-hidden="true" />
              {duration(voice.seconds)}
            </span>
            <button
              key="voice"
              type="button"
              className="msg-send"
              aria-label="Надіслати голосове"
              disabled={busy}
              onClick={() => {
                void sendVoice();
              }}
            >
              <Send aria-hidden="true" size={19} />
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className="msg-emoji-toggle"
              aria-label="Смайлики"
              aria-expanded={emoji}
              {...keepFocus}
              onClick={() => {
                setEmoji(!emoji);
              }}
            >
              <Smile aria-hidden="true" size={22} />
            </button>
            {files ? (
              <>
                <button
                  type="button"
                  className="msg-emoji-toggle"
                  aria-label="Додати фото"
                  title="Додати фото"
                  disabled={busy}
                  {...keepFocus}
                  onClick={() => {
                    chooser.current?.click();
                  }}
                >
                  <ImagePlus aria-hidden="true" size={22} />
                </button>
                <input
                  ref={chooser}
                  type="file"
                  accept={IMAGE_TYPES.join(',')}
                  hidden
                  data-testid="msg-file"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    // The same file can be chosen again after it was taken away.
                    event.target.value = '';
                    if (file) void choose(file);
                  }}
                />
              </>
            ) : null}
            <RichField
              field={field}
              value={value}
              aria-label={editing ? 'Редагувати повідомлення' : 'Повідомлення'}
              maxLength={2000}
              enterKeyHint="send"
              placeholder={placeholder}
              onChange={(next, el) => {
                write(next);
                mentions.track(el);
              }}
              onSelect={() => {
                if (field.current) mentions.track(field.current);
              }}
              onKeyDownCapture={(event) => {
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
            {files && !value.trim() && !chosen ? (
              <button
                key="record"
                type="button"
                className="msg-send"
                aria-label="Записати голосове повідомлення"
                title="Голосове повідомлення"
                disabled={busy}
                onClick={() => {
                  void voice.start();
                }}
              >
                <Mic aria-hidden="true" size={20} />
              </button>
            ) : (
              <button
                key="send"
                type="submit"
                className="msg-send"
                aria-label={editing ? 'Зберегти' : 'Надіслати'}
                disabled={(!value.trim() && !chosen) || busy}
                {...keepFocus}
              >
                {editing ? (
                  <Check aria-hidden="true" size={20} />
                ) : (
                  <Send aria-hidden="true" size={19} />
                )}
              </button>
            )}
          </>
        )}
      </form>
      <FormatBar field={field} onChange={write} row />
      <p className="msg-keys">
        Enter — надіслати · Shift+Enter — новий рядок · ↑ — змінити останнє · @ — згадати людину ·
        виділи слова, щоб оформити
      </p>
    </div>
  );
}
