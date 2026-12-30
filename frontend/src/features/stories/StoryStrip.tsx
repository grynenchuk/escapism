import './stories.css';

import { Plus } from 'lucide-react';
import { type CSSProperties, type ReactNode, useEffect, useState } from 'react';

import { useMe } from '@/features/auth/session';
import { PinnedBadge } from '@/features/economy/Cosmetics';
import { Avatar, hue } from '@/features/shell/AppShell';

import { type Story, useStories } from './api';
import { allSeen, byOwner, ownerKey, ownerName } from './group';
import { StoryEditor } from './StoryEditor';
import { StoryViewer } from './StoryViewer';
import { warm } from './warm';

/** The story a ring opens with. */
const opening = (group: Story[]) => group.find((item) => !item.seen) ?? group[0];

/** How many rings get their first picture in advance, and how long the page itself goes first. */
const AHEAD = 2;
const AFTER = 1200;

/**
 * The row of rings. Without `community` it is everyone's stories and "add" makes one's own; with it,
 * the community's stories, and "add" is offered to its staff only (the server checks it again).
 */
export function StoryStrip({
  community,
  canAdd = true,
  children,
}: {
  community?: { slug: string; name: string };
  canAdd?: boolean;
  /** More round doors at the start of the row. */
  children?: ReactNode;
}) {
  const me = useMe().data;
  const stories = useStories(community ? { community: community.slug } : {}, Boolean(me));
  const [viewing, setViewing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const groups = byOwner(stories.data ?? []);
  const known = stories.data;
  useEffect(() => {
    if (!known) return;
    const timer = window.setTimeout(() => {
      for (const group of byOwner(known).slice(0, AHEAD))
        if (!allSeen(group)) warm(opening(group), 'low');
    }, AFTER);
    return () => {
      window.clearTimeout(timer);
    };
  }, [known]);
  if (community && !canAdd && !groups.length) return null;
  return (
    <section
      className="st-strip"
      aria-label={community ? `Історії спільноти «${community.name}»` : 'Історії'}
    >
      {canAdd ? (
        <button
          type="button"
          className="st-ring is-add"
          onClick={() => {
            setAdding(true);
          }}
        >
          <span>
            <Plus aria-hidden="true" size={22} />
          </span>
          <small>{community ? 'Від спільноти' : 'Твоя історія'}</small>
        </button>
      ) : null}
      {children}
      {/* Where a page does not wait for the stories, their places are kept. */}
      {stories.isLoading
        ? [0, 1, 2].map((place) => (
            <span key={place} className="st-ring is-waiting" aria-hidden="true">
              <span />
              <small>&nbsp;</small>
            </span>
          ))
        : null}
      {groups.map((group) => {
        const story = opening(group);
        if (!story) return null;
        const name = ownerName(story);
        const seen = allSeen(group);
        return (
          <button
            key={ownerKey(story)}
            type="button"
            className={`st-ring ${seen ? 'is-seen' : ''}`}
            aria-label={`Історії ${story.community ? 'спільноти' : 'автора'} ${name}${seen ? ', переглянуті' : ''}`}
            // The picture sets off before the tap or the click is over.
            onPointerEnter={() => {
              warm(story);
            }}
            onPointerDown={() => {
              warm(story);
            }}
            onClick={() => {
              setViewing(story.id);
            }}
          >
            <span style={{ '--h': hue(name) } as CSSProperties}>
              <Avatar
                name={name}
                size="lg"
                appearance={story.community ? {} : story.author.appearance}
              />
              {story.community ? null : <PinnedBadge appearance={story.author.appearance} />}
            </span>
            <small>{name}</small>
          </button>
        );
      })}
      {stories.isError ? <p className="st-note">Історії не завантажились.</p> : null}
      {adding ? (
        <StoryEditor
          community={community}
          onClose={() => {
            setAdding(false);
          }}
        />
      ) : null}
      {viewing ? (
        <StoryViewer
          stories={stories.data ?? []}
          start={viewing}
          onClose={() => {
            setViewing(null);
          }}
        />
      ) : null}
    </section>
  );
}
