import './attachment.css';

import { Pause, Play, X } from 'lucide-react';
import { type PointerEvent, type SyntheticEvent, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import type { components } from '@/shared/api/schema';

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

const HOLD = 450;

function Picture({ attachment }: { attachment: Attached }) {
  const [open, setOpen] = useState(false);
  const [broken, setBroken] = useState(false);
  const hold = useRef<number | undefined>(undefined);
  const held = useRef(false);
  const release = () => {
    window.clearTimeout(hold.current);
  };
  useEffect(() => release, []);

  // iPhones send no `contextmenu` for a long press, and a tap is taken by the picture itself.
  const press = (event: PointerEvent<HTMLButtonElement>) => {
    held.current = false;
    if (event.pointerType !== 'touch') return;
    const { currentTarget: target, clientX, clientY } = event;
    hold.current = window.setTimeout(() => {
      held.current = true;
      target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX, clientY }));
    }, HOLD);
  };

  if (broken) return <p className="msg-gone">Фото не завантажилося.</p>;
  return (
    <>
      <button
        type="button"
        className="msg-picture"
        aria-label="Відкрити фото"
        onPointerDown={press}
        onPointerMove={(event) => {
          if (Math.abs(event.movementX) + Math.abs(event.movementY) > 4) release();
        }}
        onPointerUp={release}
        onPointerCancel={release}
        onClick={() => {
          if (!held.current) setOpen(true);
        }}
      >
        <img
          src={attachment.url}
          alt="Фото"
          width={attachment.width ?? undefined}
          height={attachment.height ?? undefined}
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
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const [broken, setBroken] = useState(false);
  // The length comes with the message: recordings made in a browser often do not say it themselves.
  const length = Math.max(seconds, Math.ceil(at), 1);

  const toggle = () => {
    const player = audio.current;
    if (!player) return;
    if (!player.paused) {
      player.pause();
      return;
    }
    // One voice at a time.
    document.querySelectorAll('audio').forEach((other) => {
      if (other !== player) other.pause();
    });
    player.play().catch(() => {
      setBroken(true);
    });
  };

  return (
    <div className="msg-voice">
      <button type="button" aria-label={playing ? 'Пауза' : 'Слухати'} onClick={toggle}>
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
          const to = Number(event.target.value);
          setAt(to);
          if (audio.current) audio.current.currentTime = to;
        }}
      />
      <span>{broken ? 'не грає' : duration(at > 0 ? at : seconds)}</span>
      {/* A voice message has no captions to offer. */}
      {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
      <audio
        ref={audio}
        src={url}
        preload="none"
        onPlay={() => {
          setPlaying(true);
        }}
        onPause={() => {
          setPlaying(false);
        }}
        onTimeUpdate={(event) => {
          setAt(event.currentTarget.currentTime);
        }}
        onEnded={() => {
          setAt(0);
        }}
      />
    </div>
  );
}
