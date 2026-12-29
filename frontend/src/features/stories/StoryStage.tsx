import './stories.css';

import { ExternalLink } from 'lucide-react';
import type { PointerEvent, ReactNode, Ref } from 'react';

import type { components } from '@/shared/api/schema';

import type { Story, StoryMedia, StoryText } from './api';
import { domainOf } from './link';

export type StoryWork = Pick<
  components['schemas']['WorkCard'],
  'slug' | 'title' | 'author' | 'cover_url'
>;

/** The photo itself, out of focus, where the photo does not reach. Videos keep the chosen background. */
export function StoryGlow({ media }: { media: StoryMedia | null }) {
  if (!media?.content_type.startsWith('image/')) return null;
  return <img className="st-glow" src={media.url} alt="" draggable={false} />;
}

/** What a story shows: the same picture in the editor's preview and in the viewer. */
export function StoryCanvas({
  media,
  texts,
  link,
  video,
  onMove,
  children,
}: {
  media: StoryMedia | null;
  texts: StoryText[];
  link?: Story['link'];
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
        <img
          key={media.id}
          className="st-media"
          src={media.url}
          alt=""
          draggable={false}
          onLoad={({ currentTarget: photo }) => {
            // With its proportions known the photo has edges of its own, to be rounded and shaded.
            if (photo.naturalHeight)
              photo.style.setProperty('--ratio', String(photo.naturalWidth / photo.naturalHeight));
          }}
        />
      ) : null}
      {children}
      {link ? <LinkSticker link={link} live={!onMove} /> : null}
      {texts.map((item, index) => (
        // Dragging is a shortcut: the editor also has sliders for the place.
        <p
          // Texts have no identity of their own; their order does not change while shown.
          key={index}
          className={`st-text is-${item.size} is-font-${item.font} is-${item.align} ${item.plate ? 'has-plate' : ''} ${onMove ? 'is-movable' : ''}`}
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

/** The link of a story: its words and always the domain. In the editor it does not open. */
function LinkSticker({ link, live }: { link: NonNullable<Story['link']>; live: boolean }) {
  const domain = domainOf(link.url);
  const inside = (
    <>
      <ExternalLink aria-hidden="true" size={18} />
      <span>
        <strong>{link.label || domain}</strong>
        {link.label ? <small>{domain}</small> : null}
      </span>
    </>
  );
  return live ? (
    <a className="st-link" href={link.url} target="_blank" rel="noopener noreferrer nofollow ugc">
      {inside}
    </a>
  ) : (
    <p className="st-link">{inside}</p>
  );
}
