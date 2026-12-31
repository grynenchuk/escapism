import { useState } from 'react';

import { type SectionId, SECTIONS } from './navigation';

const KEY = 'escapism:menu-closed';
// What a person rarely needs every day starts folded.
const AT_FIRST: SectionId[] = ['leisure'];

function read(): SectionId[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (!Array.isArray(saved)) return AT_FIRST;
    return SECTIONS.map(({ id }) => id).filter((id) => saved.includes(id));
  } catch {
    return AT_FIRST;
  }
}

/** Which parts of the menu are folded, kept in this browser. */
export function useClosedSections(): [SectionId[], (id: SectionId) => void] {
  const [closed, setClosed] = useState(read);
  return [
    closed,
    (id) => {
      const next = closed.includes(id) ? closed.filter((one) => one !== id) : [...closed, id];
      setClosed(next);
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        // Not kept: the menu still folds until the page is closed.
      }
    },
  ];
}
