import './honours.css';

import { Crown } from 'lucide-react';

import { plural } from '@/shared/lib/plural';

import { useHonours } from './api';
import { CreatorMark, isCreator } from './CreatorMark';
import { number } from './labels';

/** The few honours shown beside the name: the main title and what it rests on. */
export function ProfileSummary({ slug }: { slug: string }) {
  const { data } = useHonours(slug);
  if (!data) return null;
  const { stats, titles } = data;
  const creator = titles.some(isCreator);
  // The mark already says it, so the same title is not repeated beside it.
  const title = data.primary_title && !isCreator(data.primary_title) ? data.primary_title : null;
  const counts = [
    stats.achievements
      ? `${number(stats.achievements)} ${plural(stats.achievements, 'досягнення', 'досягнення', 'досягнень')}`
      : '',
    stats.awards
      ? `${number(stats.awards)} ${plural(stats.awards, 'нагорода', 'нагороди', 'нагород')}`
      : '',
    stats.words ? `${number(stats.words)} ${plural(stats.words, 'слово', 'слова', 'слів')}` : '',
  ].filter(Boolean);
  if (!title && !creator && !counts.length) return null;
  return (
    <p className="hn-summary">
      <CreatorMark titles={titles} />
      {title ? (
        <strong className="hn-title-chip">
          <Crown aria-hidden="true" size={15} /> {title.name}
        </strong>
      ) : null}
      <span className="hn-quiet">{counts.join(' · ')}</span>
    </p>
  );
}
