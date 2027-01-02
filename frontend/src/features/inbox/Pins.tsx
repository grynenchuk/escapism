import './chat-order.css';

import { CornerDownRight, Pin, PinOff, X } from 'lucide-react';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import { RichText } from '@/shared/components/RichText';
import { plural } from '@/shared/lib/plural';

import { type PostCard, PostInMessage } from './PostInMessage';
import { withoutPost } from './postLink';
import { useFreshPins } from './pinsSeen';
import { showMessage } from './useChatScroll';

export interface Pinned {
  id: string;
  body: string;
  author: { alias: string };
  can_pin?: boolean;
  post?: PostCard | null;
}

/**
 * What the staff pinned in a chat, behind a small button in its header. A mark on the button says that
 * something was pinned since this reader last opened the list. From the list one goes to the message; one
 * too old to be in the thread is read right there.
 */
export function PinsButton({
  chat,
  pins,
  thread,
  onUnpin,
  error,
}: {
  /** Names the chat, which remembers what was seen in it; also the `key` where chats take turns. */
  chat: string;
  pins: Pinned[];
  thread: RefObject<HTMLElement | null>;
  onUnpin: (id: string) => void;
  /** Why the last unpinning was refused. */
  error?: string | undefined;
}) {
  const [open, setOpen] = useState(false);
  // A message asked for that the thread does not hold.
  const [old, setOld] = useState<string | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const fresh = useFreshPins(
    chat,
    pins.map((pin) => pin.id),
    open,
  );
  if (!pins.length) return null;

  const count = `${String(pins.length)} ${plural(pins.length, 'закріплене повідомлення', 'закріплені повідомлення', 'закріплених повідомлень')}`;
  const close = () => {
    setOpen(false);
    setOld(null);
  };
  const go = (id: string) => {
    if (!thread.current?.querySelector(`[data-message-id="${CSS.escape(id)}"]`)) {
      setOld(id);
      return;
    }
    // The window goes first: while it is open nothing behind it can take the focus.
    flushSync(close);
    showMessage(thread.current, id, 'smooth');
  };
  return (
    <>
      <button
        ref={button}
        type="button"
        className="pins-open"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${count}${fresh ? ', є нові' : ''}`}
        title="Закріплене"
        onClick={() => {
          setOpen(true);
        }}
      >
        <Pin aria-hidden="true" size={18} />
        <span aria-hidden="true">{pins.length}</span>
        {fresh ? <i className="pins-mark" aria-hidden="true" /> : null}
      </button>
      {open ? (
        <ChatWindow
          title="Закріплене"
          onClose={() => {
            close();
            button.current?.focus();
          }}
        >
          {error ? <p role="alert">{error}</p> : null}
          <ul className="pin-list">
            {pins.map((item) => {
              const words = item.post ? withoutPost(item.body, item.post.path) : item.body;
              return (
                <li key={item.id}>
                  <b>{item.author.alias}</b>
                  {words ? (
                    <p>
                      <RichText text={words} mentions />
                    </p>
                  ) : null}
                  {item.post ? <PostInMessage post={item.post} /> : null}
                  <div className="pin-list-actions">
                    {old === item.id ? (
                      <small role="status">
                        Повідомлення давнє: у стрічці чату його вже немає.
                      </small>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          go(item.id);
                        }}
                      >
                        <CornerDownRight aria-hidden="true" size={16} /> До повідомлення
                      </button>
                    )}
                    {item.can_pin ? (
                      <button
                        type="button"
                        onClick={() => {
                          onUnpin(item.id);
                        }}
                      >
                        <PinOff aria-hidden="true" size={16} /> Відкріпити
                      </button>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </ChatWindow>
      ) : null}
    </>
  );
}

/** A small window over a chat. */
export function ChatWindow({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || dialog.open) return;
    // Older engines (and jsdom) may lack showModal; the open attribute still shows the window.
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
  }, []);
  return (
    // Escape closes it natively.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <dialog
      ref={ref}
      className="chat-window"
      aria-label={title}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div>
        <header>
          <h2>{title}</h2>
          <button type="button" aria-label="Закрити" onClick={onClose}>
            <X aria-hidden="true" size={19} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
