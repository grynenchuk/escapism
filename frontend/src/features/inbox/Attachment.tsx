import './attachment.css';

import { Pause, Play, X } from 'lucide-react';
import { type CSSProperties, type SyntheticEvent, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import type { components } from '@/shared/api/schema';

import { useHold } from './useHold';
import { usePlayer } from './usePlayer';

export type Attached = components['schemas']['AttachmentOut'];

export const attachedName = (attachment: Attached) =>
  attachment.kind === 'audio' ? 'Голосове повідомлення' : 'Фото';

export const duration = (seconds: number) =>
  `${String(Math.floor(seconds / 60))}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

/** The picture or the voice recording of a message. */
export function Attachment({ attachment }: { attachment: Attached }) {
  return attachment.kind === 'audio' ? (
    <Voice url={attachment.url} seconds={attachment.seconds ?? 0} />
  ) : (
    <Picture attachment={attachment} />
  );
}

/** What happens inside must not count as a touch of the message around it. */
const own = (event: SyntheticEvent) => {
  event.stopPropagation();
};

function Picture({ attachment }: { attachment: Attached }) {
  const [open, setOpen] = useState(false);
  const [broken, setBroken] = useState(false);
  const hold = useHold();

  if (broken) return <p className="msg-gone">Фото не завантажилося.</p>;
  return (
    <>
      <button
        type="button"
        className="msg-picture"
        aria-label="Відкрити фото"
        {...hold.handlers}
        onClick={() => {
          if (!hold.wasHeld()) setOpen(true);
        }}
      >
        <img
          src={attachment.url}
          alt="Фото"
          style={
            attachment.width && attachment.height
              ? ({ '--wide': attachment.width, '--high': attachment.height } as CSSProperties)
              : undefined
          }
          loading="lazy"
          onError={() => {
            setBroken(true);
          }}
        />
      </button>
      {open
        ? createPortal(
            <Viewer
              url={attachment.url}
              onClose={() => {
                setOpen(false);
              }}
            />,
            document.body,
          )
        : null}
    </>
  );
}

function Viewer({ url, onClose }: { url: string; onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    close.current?.focus();
    return () => {
      before?.focus({ preventScroll: true });
    };
  }, []);
  return (
    // The keyboard closes it with Escape or the button, which alone takes the focus.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <div
      className="msg-viewer"
      role="dialog"
      aria-modal="true"
      aria-label="Фото"
      onClick={(event) => {
        event.stopPropagation();
        onClose();
      }}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === 'Escape') onClose();
        if (event.key === 'Tab') event.preventDefault();
      }}
      onPointerDown={own}
      onPointerUp={own}
      onContextMenu={own}
    >
      <img src={url} alt="Фото на весь екран" />
      <button ref={close} type="button" aria-label="Закрити">
        <X aria-hidden="true" size={22} />
      </button>
    </div>
  );
}

function Voice({ url, seconds }: { url: string; seconds: number }) {
  const player = usePlayer(seconds);
  const { at, length, playing } = player;

  return (
    <div className="msg-voice">
      <button type="button" aria-label={playing ? 'Пауза' : 'Слухати'} onClick={player.toggle}>
        {playing ? <Pause aria-hidden="true" size={18} /> : <Play aria-hidden="true" size={18} />}
      </button>
      <input
        type="range"
        min={0}
        max={length}
        step={0.1}
        value={at}
        aria-label="Перемотати голосове повідомлення"
        aria-valuetext={`${duration(at)} з ${duration(length)}`}
        onClick={own}
        onPointerDown={own}
        onChange={(event) => {
          player.seek(Number(event.target.value));
        }}
      />
      <span>{player.broken ? 'не грає' : duration(at > 0 ? at : seconds)}</span>
      {/* A voice message has no captions to offer. */}
      {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
      <audio src={url} {...player.audio} />
    </div>
  );
}
