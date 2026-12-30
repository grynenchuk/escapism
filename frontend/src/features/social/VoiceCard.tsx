import '@/styles/leaf.css';
import './voice-card.css';

import { Pause, Play } from 'lucide-react';
import type { CSSProperties } from 'react';

import { duration } from '@/features/inbox/Attachment';
import { usePlayer } from '@/features/inbox/usePlayer';
import type { components } from '@/shared/api/schema';

export type PostVoice = components['schemas']['VoiceOut'];

/** The voice drawn as reeds over still water; `at`, from 0 to 1, is how far the moon has gone over them. */
export function VoiceReeds({ levels, at = 1 }: { levels: number[]; at?: number }) {
  return (
    <span className="vc-reeds" aria-hidden="true">
      {levels.map((level, index) => (
        <i
          // The reeds never change places.
          key={index}
          className={index / levels.length < at ? 'is-heard' : ''}
          style={{ '--l': level } as CSSProperties}
        />
      ))}
    </span>
  );
}

/** A post read aloud: a night over water, where the moon moves along the voice. */
export function VoiceCard({ voice, author }: { voice: PostVoice; author: string }) {
  const player = usePlayer(voice.seconds);
  const { at, length, playing } = player;
  const part = at / length;
  return (
    <figure className={`vc ${playing ? 'is-playing' : ''}`}>
      <figcaption>
        <small>Прочитано вголос</small>
        <strong>{voice.caption || author}</strong>
        {voice.caption ? <span>читає {author}</span> : null}
      </figcaption>
      <div className="vc-play">
        <button type="button" aria-label={playing ? 'Пауза' : 'Слухати'} onClick={player.toggle}>
          {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
        </button>
        <div className="vc-water" style={{ '--at': part } as CSSProperties}>
          <VoiceReeds levels={Array.from(voice.wave, (digit) => Number(digit) / 9)} at={part} />
          <svg className="vc-moon" viewBox="0 0 20 20" aria-hidden="true">
            <path d="M13.5 2.2a8 8 0 1 0 0 15.6 6.6 6.6 0 1 1 0-15.6z" />
          </svg>
          <input
            type="range"
            min={0}
            max={length}
            step={0.1}
            value={at}
            aria-label="Перемотати запис"
            aria-valuetext={`${duration(at)} з ${duration(length)}`}
            onChange={(event) => {
              player.seek(Number(event.target.value));
            }}
          />
        </div>
        <time>{player.broken ? 'не грає' : duration(at > 0 ? at : voice.seconds)}</time>
      </div>
      {/* A recording of a voice has no captions to offer. */}
      {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
      <audio src={voice.url} {...player.audio} />
    </figure>
  );
}
