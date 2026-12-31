import type { components } from '@/shared/api/schema';
import content from '@/shared/content/rubrics.json';

/*
 * Tab titles of the pages search engines list. The server writes the same ones into the page
 * (backend/app/modules/seo/service.py), so change them together.
 */
export const HOME_TITLE = 'Escapism — читати й публікувати твори українською';
export const READ_TITLE = 'Читати вірші, прозу та книги українською — Escapism';
export const CONTESTS_TITLE = 'Літературні конкурси — Escapism';
export const EVENTS_TITLE = 'Літературні події — Escapism';

const RUBRICS: Record<string, { title: string; description: string }> = content.rubrics;

/** The words of a rubric's own page; a rubric added later gets them from its name. */
export function rubricWords(slug: string, label: string): { title: string; description: string } {
  return (
    RUBRICS[slug] ?? {
      title: `${label} — читати українською`,
      description: `${label}: твори сучасних українських авторів на Escapism.`,
    }
  );
}

const KINDS: Record<string, string> = {
  poetry: 'вірш',
  prose: 'проза',
  essay: 'есе',
  criticism: 'критика',
  fanfiction: 'фанфік',
  drama: 'драматургія',
  translation: 'переклад',
};

type Named = Pick<components['schemas']['WorkCard'], 'title' | 'format' | 'category'> & {
  author: { alias: string };
};

/** «Вечірній трамвай — вірш, Леся — Escapism». The kind is left out when the rubric does not tell it. */
export function workTitle({ title, format, category, author }: Named): string {
  const kind = format === 'book' ? 'книга' : KINDS[category?.parent_id ?? category?.id ?? ''];
  return `${title} — ${kind ? `${kind}, ` : ''}${author.alias} — Escapism`;
}
