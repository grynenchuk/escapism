import type { Story } from './api';

/** A ring belongs to a community, or to a person for their own stories. */
export const ownerKey = (story: Story) =>
  story.community ? `community:${story.community.slug}` : `author:${story.author.slug}`;

export const ownerName = (story: Story) => story.community?.name ?? story.author.alias;

/** The story a ring opens with: the oldest not seen yet, or the oldest of all. */
export const opening = (group: Story[]) => group.find((item) => !item.seen) ?? group[0];

export const allSeen = (group: Story[]) => group.every((story) => story.seen);

/** One group per owner, oldest story first; owners with something unseen come first. */
export function byOwner(stories: Story[]): Story[][] {
  const groups = new Map<string, Story[]>();
  for (const story of stories)
    groups.set(ownerKey(story), [story, ...(groups.get(ownerKey(story)) ?? [])]);
  return [...groups.values()].sort((a, b) => Number(allSeen(a)) - Number(allSeen(b)));
}
