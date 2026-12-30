import './chat-order.css';

import { List, Pin, PinOff, X } from 'lucide-react';
import { type RefObject, useEffect, useRef, useState } from 'react';

import { RichText } from '@/shared/components/RichText';
import { plain } from '@/shared/lib/rich';

import { type PostCard, PostInMessage } from './PostInMessage';
import { inLine, withoutPost } from './postLink';
import { showMessage } from './useChatScroll';

export interface Pinned {
  id: string;
  body: string;
  author: { alias: string };
  can_pin?: boolean;
  post?: PostCard | null;
}

/**
 * What the staff keep in sight above a chat. A press leads to the message and turns to the next one; a
 * message too old to be in the thread is read in the list of all that is pinned.
 */
export function PinBar({
  pins,
  thread,
  onUnpin,
}: {
  pins: Pinned[];
  thread: RefObject<HTMLElement | null>;
  onUnpin: (id: string) => void;
}) {
  const [turn, setTurn] = useState(0);
  const [open, setOpen] = useState(false);
  const at = turn % Math.max(pins.length, 1);
  const pin = pins[at];
  if (!pin) return null;
  return (
    <div className="pin-bar" role="region" aria-label="Закріплене">
      <button
        type="button"
        className="pin-bar-main"
        onClick={() => {
          if (thread.current && showMessage(thread.current, pin.id, 'smooth')) setTurn(at + 1);
          else setOpen(true);
        }}
      >
        <Pin aria-hidden="true" size={17} />
        <span>
          <b>
            Закріплено{pins.length > 1 ? ` ${String(at + 1)} з ${String(pins.length)}` : ''} ·{' '}
            {pin.author.alias}
          </b>
          <span>{inLine(plain(pin.body))}</span>
        </span>
      </button>
      <button
        type="button"
        className="pin-bar-all"
        aria-label="Усе закріплене"
        title="Усе закріплене"
        onClick={() => {
          setOpen(true);
        }}
      >
        <List aria-hidden="true" size={19} />
      </button>
      {open ? (
        <ChatWindow
          title="Закріплене"
          onClose={() => {
            setOpen(false);
          }}
        >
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
                </li>
              );
            })}
          </ul>
        </ChatWindow>
      ) : null}
    </div>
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
