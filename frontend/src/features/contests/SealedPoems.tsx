import './poems.css';

import { Feather } from 'lucide-react';

import { plural } from '@/shared/lib/plural';

import { entriesLabel, formatDate } from './labels';
import type { Contest } from './types';

/** While poems are still being sent, readers are told how many there are and when they open. */
export function SealedPoems({ contest }: { contest: Contest }) {
  const count = contest.entries_count;
  return (
    <div className="poems-sealed">
      <Feather aria-hidden="true" size={22} strokeWidth={1.4} />
      <p className="poems-sealed-title">
        {count
          ? `${entriesLabel(count)} вже ${plural(count, 'чекає', 'чекають', 'чекають')} на читачів`
          : 'Віршів ще немає. Твій може бути першим'}
      </p>
      <p>
        {contest.can_manage
          ? 'Поки триває прийом, усі вірші бачиш лише ти як куратор. '
          : 'Поки триває прийом, вірші закриті для всіх. '}
        {contest.judging !== 'jury'
          ? `Відкриються ${formatDate(contest.submissions_close_at)}, разом із голосуванням.`
          : contest.anonymous
            ? 'Відкриються, коли оголосять результати.'
            : `Відкриються ${formatDate(contest.submissions_close_at)}, разом із суддівством.`}
      </p>
    </div>
  );
}
