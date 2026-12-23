import type { components } from '@/shared/api/schema';

/* Rubrics have two levels: a rubric and the genres within it. */

type Category = components['schemas']['CategoryOut'];

export function topRubrics(categories: Category[]): Category[] {
  return categories.filter((category) => !category.parent_id);
}

export function genresOf(categories: Category[], rubricId: string): Category[] {
  return categories.filter((category) => category.parent_id === rubricId);
}

/** The rubric a choice belongs to: a genre's parent, or the rubric itself. */
export function rubricOf(categories: Category[], id: string): string {
  return categories.find((category) => category.id === id)?.parent_id ?? id;
}

/** Every rubric and genre for one flat list, each genre after its rubric and named with it. */
export function rubricOptions(categories: Category[]): (readonly [string, string])[] {
  return topRubrics(categories).flatMap((rubric) => [
    [rubric.id, rubric.label] as const,
    ...genresOf(categories, rubric.id).map(
      (genre) => [genre.id, `${rubric.label} — ${genre.label}`] as const,
    ),
  ]);
}
