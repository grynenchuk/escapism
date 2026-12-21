import { Plus } from 'lucide-react';
import { useSearchParams } from 'react-router';

import { useMe } from '@/features/auth/session';
import { useContests } from '@/features/contests/api';
import { CONTEST_GRID, ContestCard } from '@/features/contests/ContestCard';
import { PHASE_LABELS } from '@/features/contests/labels';
import type { ContestPhase } from '@/features/contests/types';
import { ButtonLink } from '@/shared/components/Button';
import { Empty, Listing } from '@/shared/components/Listing';
import { Masthead } from '@/shared/components/Masthead';

const TABS: { id: ContestPhase | 'all' | 'mine'; label: string }[] = [
  { id: 'all', label: 'Усі' },
  { id: 'submissions', label: PHASE_LABELS.submissions },
  { id: 'voting', label: PHASE_LABELS.voting },
  { id: 'upcoming', label: PHASE_LABELS.upcoming },
  { id: 'finished', label: 'Завершені' },
  { id: 'mine', label: 'Мої' },
];

export function ContestsPage() {
  const signedIn = Boolean(useMe().data);
  const [params, setParams] = useSearchParams();
  const tab = TABS.find((entry) => entry.id === params.get('show'))?.id ?? 'all';
  const contests = useContests(
    tab === 'mine' ? { mine: true } : tab === 'all' ? {} : { phase: tab },
  );
  return (
    <div className="mx-auto grid w-full max-w-(--page-wide) min-w-0 gap-6">
      <title>Конкурси — Escapism</title>
      <Masthead
        kicker="Спільнота"
        title="Конкурси"
        lead="Подайте вірш або розставте три перші місця: переможців визначають читачі."
        actions={
          <ButtonLink to="/contests/new">
            <Plus aria-hidden="true" size={16} /> Створити конкурс
          </ButtonLink>
        }
      />
      <div role="group" aria-label="Які конкурси показати" className="segmented flex flex-wrap">
        {TABS.filter((entry) => signedIn || entry.id !== 'mine').map((entry) => (
          <button
            key={entry.id}
            type="button"
            aria-pressed={tab === entry.id}
            onClick={() => {
              setParams(entry.id === 'all' ? {} : { show: entry.id }, {
                replace: true,
                preventScrollReset: true,
              });
            }}
          >
            {entry.label}
          </button>
        ))}
      </div>
      <Listing
        query={contests}
        className={CONTEST_GRID}
        empty={
          <Empty title={tab === 'mine' ? 'У вас ще немає конкурсів' : 'Тут поки порожньо'}>
            <p>Створіть конкурс: спочатку це чернетка.</p>
          </Empty>
        }
      >
        {(contest) => <ContestCard key={contest.id} contest={contest} />}
      </Listing>
    </div>
  );
}
