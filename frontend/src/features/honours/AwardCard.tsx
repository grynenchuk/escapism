import { Award as Medal } from 'lucide-react';

import { day } from './labels';
import type { Award } from './types';

/** One award, more solemn than an achievement. Pressing it shows everything known about it. */
export function AwardCard({ award, onOpen }: { award: Award; onOpen: () => void }) {
  return (
    <li className="hn-award" data-place={award.place ?? undefined}>
      <button type="button" aria-haspopup="dialog" onClick={onOpen}>
        <span className="hn-seal" aria-hidden="true">
          {award.place ?? <Medal size={24} />}
        </span>
        <span className="hn-award-title">{award.title}</span>
        <span className="hn-quiet">{award.contest_title || award.issuer}</span>
        <span className="hn-date">{day(award.created_at)}</span>
      </button>
    </li>
  );
}
