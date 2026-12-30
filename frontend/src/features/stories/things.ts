import { type Item, useShop } from '@/features/economy/api';

import type { Story, StoryText } from './api';

type Part = 'font' | 'background' | 'frame';

const slugOf = (part: Part, look: string) => `story-${part}-${look}`;

/** Everything of the shop a story uses, by the names of the shop. */
const used = (story: { texts: StoryText[]; background: string; frame: string }) => [
  slugOf('background', story.background),
  slugOf('frame', story.frame),
  ...story.texts.map((item) => slugOf('font', item.font)),
];

/** The things for stories: which of them the shop has, and which the person has yet to buy. */
export function useStoryThings() {
  const items = new Map(
    useShop()
      .data?.items.filter((item) => item.category === 'story')
      .map((item): [string, Item] => [item.slug, item]),
  );
  return {
    find: (part: Part, look: string) => items.get(slugOf(part, look)),
    /** What the story already had stays with it, whoever changes the rest. */
    missing: (now: Parameters<typeof used>[0], before: Story | undefined) => {
      const had = before ? used(before) : [];
      return [...new Set(used(now))].flatMap((slug) => {
        const item = items.get(slug);
        return item && !item.owned && !had.includes(slug) ? [item] : [];
      });
    },
  };
}
