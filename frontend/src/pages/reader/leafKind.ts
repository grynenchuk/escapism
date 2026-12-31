import type { components } from '@/shared/api/schema';
import { hue } from '@/shared/lib/hue';
import { plain } from '@/shared/lib/rich';

export type LeafWork = Pick<
  components['schemas']['WorkCard'],
  'slug' | 'title' | 'format' | 'category' | 'excerpt' | 'summary' | 'cover_url'
>;

/** The hue of each kind of writing; works of one kind differ from each other a little around it. */
const HUES = {
  poetry: 262,
  prose: 24,
  book: 158,
  drama: 344,
  essay: 38,
  criticism: 206,
  translation: 182,
  fanfiction: 296,
  'literary-blog': 12,
  general: 224,
};

export type LeafKind = keyof typeof HUES;

const isKind = (id: string): id is LeafKind => Object.hasOwn(HUES, id);

/** Verse is set in short lines, and in several of them. */
function isVerse(text: string): boolean {
  const lines = plain(text)
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  return lines.length > 1 && lines.every((line) => line.length <= 60);
}

/** Poems are set in the middle of a phone's screen: the rubric says so or, without one, the short lines. */
export function isPoetry(work: Pick<LeafWork, 'category' | 'excerpt'>): boolean {
  const { category } = work;
  if (!category) return isVerse(work.excerpt);
  return (category.parent_id ?? category.id) === 'poetry' || category.id === 'translation-poetry';
}

/** What a work is: by its rubric or, when its author chose none, by how it is written. */
export function kindOf(work: LeafWork): LeafKind {
  if (work.format === 'book') return 'book';
  const rubric = work.category?.parent_id ?? work.category?.id ?? '';
  if (isKind(rubric)) return rubric;
  if (isVerse(work.excerpt)) return 'poetry';
  return work.format === 'article' ? 'essay' : 'prose';
}

export const kindHue = (kind: LeafKind, slug: string) => HUES[kind] + (hue(slug) % 53) - 26;
