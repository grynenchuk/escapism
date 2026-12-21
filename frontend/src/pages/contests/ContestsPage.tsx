import '@/features/contests/contest-index.css';

import { Plus } from 'lucide-react';
import { useSearchParams } from 'react-router';

import { useMe } from '@/features/auth/session';
import { useContests } from '@/features/contests/api';
import { CONTEST_GRID, ContestCard } from '@/features/contests/ContestCard';
import { ContestGuide } from '@/features/contests/ContestGuide';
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
    <div className="contest-index mx-auto grid w-full max-w-(--page-wide) min-w-0">
      <title>Конкурси — Escapism</title>
      <Masthead
        kicker="Спільнота"
        title="Конкурси"
        lead="Спершу всі подають вірші, потім читачі відкривають їх разом і обирають три найкращі."
        actions={
          <ButtonLink to="/contests/new">
            <Plus aria-hidden="true" size={16} /> Створити конкурс
          </ButtonLink>
        }
      />
      <ContestGuide />
      <div
        role="group"
        aria-label="Які конкурси показати"
        className="contest-tabs segmented flex flex-nowrap"
      >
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
          <Empty title={tab === 'mine' ? 'У тебе ще немає конкурсів' : 'Тут поки порожньо'}>
            <p>Створи конкурс: спочатку це чернетка.</p>
          </Empty>
        }
      >
        {(contest) => <ContestCard key={contest.id} contest={contest} />}
      </Listing>
    </div>
  );
}
