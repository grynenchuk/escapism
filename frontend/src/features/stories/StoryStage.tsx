import './stories.css';

import type { PointerEvent, ReactNode, Ref } from 'react';

import type { components } from '@/shared/api/schema';

import type { StoryMedia, StoryText } from './api';

export type StoryWork = Pick<
  components['schemas']['WorkCard'],
  'slug' | 'title' | 'author' | 'cover_url'
>;

/** What a story shows: the same picture in the editor's preview and in the viewer. */
export function StoryCanvas({
  media,
  texts,
  video,
  onMove,
  children,
}: {
  media: StoryMedia | null;
  texts: StoryText[];
  /** Given in the viewer: the video plays once, with sound, and reports how far it is. */
  video?: { ref: Ref<HTMLVideoElement>; onTime: (share: number) => void; onEnd: () => void };
  /** Given in the editor: a text can be dragged to its place. */
  onMove?: (index: number, x: number, y: number) => void;
  children?: ReactNode;
}) {
  const drag = (index: number) => (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.parentElement?.getBoundingClientRect();
    if (!onMove || !box || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const share = (value: number) => Math.round(Math.min(100, Math.max(0, value * 100)));
    onMove(
      index,
      share((event.clientX - box.left) / box.width),
      share((event.clientY - box.top) / box.height),
    );
  };
  return (
    <div className="st-canvas">
      {media?.content_type.startsWith('video/') ? (
        // A person's own short clip: there are no captions to offer.
        // eslint-disable-next-line jsx-a11y/media-has-caption
        <video
          key={media.id}
          ref={video?.ref}
          className="st-media"
          src={media.url}
          autoPlay
          playsInline
          loop={!video}
          muted={!video}
          onTimeUpdate={(event) => {
            const { currentTime, duration } = event.currentTarget;
            if (duration) video?.onTime(currentTime / duration);
          }}
          onEnded={video?.onEnd}
        />
      ) : media ? (
        <img className="st-media" src={media.url} alt="" draggable={false} />
      ) : null}
      {children}
      {texts.map((item, index) => (
        // Dragging is a shortcut: the editor also has sliders for the place.
        <p
          // Texts have no identity of their own; their order does not change while shown.
          key={index}
          className={`st-text is-${item.size} ${item.plate ? 'has-plate' : ''} ${onMove ? 'is-movable' : ''}`}
          style={{
            left: `${String(item.x)}%`,
            top: `${String(item.y)}%`,
            color: item.color,
          }}
          onPointerDown={(event) => {
            if (onMove) event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={drag(index)}
        >
          {item.text}
        </p>
      ))}
    </div>
  );
}
