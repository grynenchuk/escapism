/** A search starts from this many letters: one or two match nearly everything. */
export const SEARCH_MIN = 3;

/** What to search for: the trimmed text, or nothing while it is still too short. */
export function searchTerm(value: string): string {
  const term = value.trim();
  return term.length >= SEARCH_MIN ? term : '';
}
