import '@/features/contests/contest-index.css';

import { Plus } from 'lucide-react';
import { useSearchParams } from 'react-router';

import { useSearchReport } from '@/features/tracking/useSearchReport';
import { useMe } from '@/features/auth/session';
import { useCategories, useContests } from '@/features/contests/api';
import { CONTEST_GRID, ContestCard } from '@/features/contests/ContestCard';
import { ContestGuide } from '@/features/contests/ContestGuide';
import { PHASE_LABELS, SCOPE_LABELS } from '@/features/contests/labels';
import type { ContestPhase, ContestScope } from '@/features/contests/types';
import { ButtonLink } from '@/shared/components/Button';
import { Empty, Listing } from '@/shared/components/Listing';
import { Masthead } from '@/shared/components/Masthead';
import { SearchField } from '@/shared/components/SearchField';
import { searchTerm } from '@/shared/lib/search';
import { CONTESTS_TITLE } from '@/shared/seo/titles';

const TABS: { id: ContestPhase | 'all' | 'mine' | 'judging'; label: string }[] = [
  { id: 'all', label: 'Усі' },
  { id: 'submissions', label: PHASE_LABELS.submissions },
  { id: 'voting', label: PHASE_LABELS.voting },
  { id: 'upcoming', label: PHASE_LABELS.upcoming },
  { id: 'finished', label: 'Завершені' },
  { id: 'mine', label: 'Мої' },
  { id: 'judging', label: 'Суджу' },
];

export function ContestsPage() {
  const signedIn = Boolean(useMe().data);
  const [params, setParams] = useSearchParams();
  const tab = TABS.find((entry) => entry.id === params.get('show'))?.id ?? 'all';
  const typed = params.get('q') ?? '';
  const q = searchTerm(typed);
  const scope = params.get('scope') as ContestScope | null;
  const category = params.get('category') ?? '';
  const community = params.get('community') ?? '';
  const categories = useCategories();
  const contests = useContests({
    ...(tab === 'mine'
      ? { mine: true }
      : tab === 'judging'
        ? { judging: true }
        : tab === 'all'
          ? {}
          : { phase: tab }),
    ...(q ? { q } : {}),
    ...(scope ? { scope } : {}),
    ...(category ? { category } : {}),
    ...(community ? { community } : {}),
  });
  useSearchReport(
    'contests',
    q,
    scope || category || community
      ? undefined
      : contests.data?.pages[0] && contests.data.pages[0].total > 0,
  );
  const filtered = Boolean(q || scope || category || community);
  const set = (key: string, value: string) => {
    setParams(
      (current) => {
        if (value) current.set(key, value);
        else current.delete(key);
        return current;
      },
      { replace: true, preventScrollReset: true },
    );
  };
  return (
    <div className="contest-index mx-auto grid w-full max-w-(--page-wide) min-w-0">
      <title>{CONTESTS_TITLE}</title>
      <div className="index-side">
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
          {TABS.filter((entry) => signedIn || (entry.id !== 'mine' && entry.id !== 'judging')).map(
            (entry) => (
              <button
                key={entry.id}
                type="button"
                aria-pressed={tab === entry.id}
                onClick={() => {
                  set('show', entry.id === 'all' ? '' : entry.id);
                }}
              >
                {entry.label}
              </button>
            ),
          )}
        </div>
        <div className="contest-filters">
          <SearchField
            label="Пошук за назвою"
            placeholder="Назва конкурсу"
            value={typed}
            onChange={(value) => {
              set('q', value);
            }}
          />
          <select
            aria-label="Область доступу"
            value={scope ?? ''}
            onChange={(event) => {
              set('scope', event.target.value);
            }}
          >
            <option value="">Усі конкурси</option>
            {Object.entries(SCOPE_LABELS).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
          <select
            aria-label="Категорія"
            value={category}
            onChange={(event) => {
              set('category', event.target.value);
            }}
          >
            <option value="">Усі категорії</option>
            {categories.data?.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <Listing
        query={contests}
        className={CONTEST_GRID}
        empty={
          <Empty
            title={
              filtered
                ? 'За цими умовами нічого немає'
                : tab === 'mine'
                  ? 'У тебе ще немає конкурсів'
                  : 'Тут поки порожньо'
            }
          >
            <p>
              {filtered
                ? 'Спробуй змінити пошук чи фільтри.'
                : 'Створи конкурс: спочатку це чернетка.'}
            </p>
          </Empty>
        }
      >
        {(contest) => <ContestCard key={contest.id} contest={contest} />}
      </Listing>
    </div>
  );
}
