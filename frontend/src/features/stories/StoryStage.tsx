import './stories.css';

import { ExternalLink } from 'lucide-react';
import type { CSSProperties, KeyboardEvent, ReactNode, Ref } from 'react';

import type { components } from '@/shared/api/schema';

import type { Story, StoryMedia, StoryPlace, StoryText } from './api';
import { domainOf } from './link';
import { lookOf } from './textStyle';

export type StoryWork = Pick<
  components['schemas']['WorkCard'],
  'slug' | 'title' | 'author' | 'cover_url'
>;

/** The photo itself, out of focus, where the photo does not reach. Videos keep the chosen background. */
export function StoryGlow({ media }: { media: StoryMedia | null }) {
  if (!media?.content_type.startsWith('image/')) return null;
  return <img className="st-glow" src={media.url} alt="" decoding="sync" draggable={false} />;
}

/** What a story shows: the same picture in the editor's preview and in the viewer. */
export function StoryCanvas({
  media,
  texts,
  link,
  video,
  onPhoto,
  edit,
  card,
  children,
}: {
  media: StoryMedia | null;
  texts: StoryText[];
  link?: Story['link'];
  /** Given in the viewer: the video plays once, with sound, and reports how far it is. */
  video?: { ref: Ref<HTMLVideoElement>; onTime: (share: number) => void; onEnd: () => void };
  /** The photo is on the screen, or will never be. */
  onPhoto?: () => void;
  /** Given in the editor, where the parts of a story can be taken hold of: see useTextGestures. */
  edit?: {
    /** The text being written over the story just now. */
    hidden: number | null;
    held: number | null;
    onKey: (index: number, event: KeyboardEvent) => void;
  };
  /** The work or the post, and where it was put; without a place it stands in the middle. */
  card?: { face: ReactNode; place: StoryPlace | null; label: string } | null;
  children?: ReactNode;
}) {
  return (
    <div className={`st-canvas ${card?.place ? 'has-card' : ''}`}>
      {media?.content_type.startsWith('video/') ? (
        // A person's own short clip: there are no captions to offer.
        // eslint-disable-next-line jsx-a11y/media-has-caption
        <video
          key={media.url}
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
          key={media.url}
          className="st-media"
          src={media.url}
          alt=""
          // Drawn together with the rest: moving to the next story shows no empty frame.
          decoding="sync"
          draggable={false}
          onLoad={({ currentTarget: photo }) => {
            // With its proportions known the photo has edges of its own, to be rounded and shaded.
            if (photo.naturalHeight)
              photo.style.setProperty('--ratio', String(photo.naturalWidth / photo.naturalHeight));
            onPhoto?.();
          }}
          onError={onPhoto}
        />
      ) : null}
      {card ? (
        <div
          className={`st-card ${card.place ? 'is-placed' : ''} ${edit?.held === texts.length ? 'is-held' : ''}`}
          style={
            {
              '--s': card.place?.scale ?? 1,
              left: card.place ? `${String(card.place.x)}%` : undefined,
              top: card.place ? `${String(card.place.y)}%` : undefined,
              rotate: card.place ? `${String(card.place.angle)}deg` : undefined,
            } as CSSProperties
          }
          {...(edit
            ? {
                // After the last of the texts: see useTextGestures.
                'data-text': texts.length,
                role: 'button',
                tabIndex: 0,
                'aria-label': card.label,
                onKeyDown: (event: KeyboardEvent) => {
                  edit.onKey(texts.length, event);
                },
              }
            : {})}
        >
          {card.face}
        </div>
      ) : null}
      {children}
      {link ? <LinkSticker link={link} live={!edit} /> : null}
      {texts.map((item, index) => (
        <p
          // Texts have no identity of their own; their order does not change while shown.
          key={index}
          className={`st-text ${lookOf(item)} ${edit?.held === index ? 'is-held' : ''}`}
          style={
            {
              '--s': item.scale,
              left: `${String(item.x)}%`,
              top: `${String(item.y)}%`,
              rotate: `${String(item.angle)}deg`,
              color: item.color,
            } as CSSProperties
          }
          {...(edit
            ? {
                'data-text': index,
                hidden: edit.hidden === index,
                role: 'button',
                tabIndex: 0,
                'aria-label': `Напис: ${item.text}`,
                onKeyDown: (event: KeyboardEvent) => {
                  edit.onKey(index, event);
                },
              }
            : {})}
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
    <p className="st-link" data-part="link">
      {inside}
    </p>
  );
}
