import './honours.css';

import { Feather } from 'lucide-react';

import type { UserTitle } from './types';

const CREATOR = 'escapism_creator';

export const isCreator = (title: UserTitle) => title.code === CREATOR && title.active;

/** The mark of those who made Escapism: shown whatever title its holder has chosen as the main one. */
export function CreatorMark({ titles }: { titles: UserTitle[] }) {
  const mark = titles.find(isCreator);
  if (!mark) return null;
  return (
    <strong className="hn-creator" title={mark.description}>
      <span className="hn-creator-seal" aria-hidden="true">
        <Feather size={15} />
      </span>
      {mark.name}
    </strong>
  );
}
