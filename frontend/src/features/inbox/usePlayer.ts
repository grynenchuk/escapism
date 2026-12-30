import { type RefObject, useRef, useState } from 'react';

/** Playing one recording: whether it plays, where it is, and moving along it. One voice at a time. */
export function usePlayer(seconds: number) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const [broken, setBroken] = useState(false);

  const toggle = () => {
    const player = audio.current;
    if (!player) return;
    if (!player.paused) {
      player.pause();
      return;
    }
    document.querySelectorAll('audio').forEach((other) => {
      if (other !== player) other.pause();
    });
    player.play().then(
      () => {
        setBroken(false);
      },
      () => {
        setBroken(true);
      },
    );
  };
  const seek = (to: number) => {
    setAt(to);
    if (audio.current) audio.current.currentTime = to;
  };

  return {
    playing,
    at,
    broken,
    // The length comes with the recording: those made in a browser often do not say it themselves.
    length: Math.max(seconds, Math.ceil(at), 1),
    toggle,
    seek,
    /** For the `<audio>` element. */
    audio: {
      ref: audio as RefObject<HTMLAudioElement>,
      preload: 'none' as const,
      onPlay: () => {
        setPlaying(true);
      },
      onPause: () => {
        setPlaying(false);
      },
      onTimeUpdate: () => {
        setAt(audio.current?.currentTime ?? 0);
      },
      onEnded: () => {
        setAt(0);
      },
    },
  };
}
