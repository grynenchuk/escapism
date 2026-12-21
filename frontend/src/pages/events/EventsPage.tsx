import { Plus } from 'lucide-react';
import { useSearchParams } from 'react-router';

import { useMe } from '@/features/auth/session';
import { useEvents } from '@/features/events/api';
import { EVENT_GRID, EventCard } from '@/features/events/EventCard';
import { TYPE_LABELS } from '@/features/events/labels';
import type { EventType, Phase } from '@/features/events/types';
import { ButtonLink } from '@/shared/components/Button';
import { SelectField } from '@/shared/components/Field';
import { Empty, Listing } from '@/shared/components/Listing';
import { Masthead } from '@/shared/components/Masthead';
import { SearchField } from '@/shared/components/SearchField';

const TABS: { id: Phase | 'all' | 'mine' | 'favourite'; label: string }[] = [
  { id: 'upcoming', label: 'Попереду' },
  { id: 'live', label: 'Тривають' },
  { id: 'completed', label: 'Минулі' },
  { id: 'all', label: 'Усі' },
  { id: 'mine', label: 'Мої' },
  { id: 'favourite', label: 'Обране' },
];

export function EventsPage() {
  const signedIn = Boolean(useMe().data);
  // The filters live in the address, so a list can be shared and "back" returns to it.
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const type = params.get('type') ?? '';
  const tab = TABS.find((entry) => entry.id === params.get('show'))?.id ?? 'upcoming';
  const set = (name: string, value: string) => {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value) next.set(name, value);
        else next.delete(name);
        return next;
      },
      { replace: true, preventScrollReset: true },
    );
  };
  const events = useEvents({
    ...(q.trim() ? { q: q.trim() } : {}),
    ...(type ? { type: type as EventType } : {}),
    ...(tab === 'mine'
      ? { mine: true }
      : tab === 'favourite'
        ? { mine: 'favourite' as const }
        : tab === 'all'
          ? {}
          : { phase: tab }),
  });

  return (
    <div className="mx-auto grid w-full max-w-(--page-wide) min-w-0 gap-6">
      <title>Події — Escapism</title>
      <Masthead
        kicker="Спільнота"
        title="Події"
        lead="Читання, майстерні та зустрічі: наживо й онлайн."
        actions={
          <ButtonLink to="/events/new">
            <Plus aria-hidden="true" size={16} /> Створити подію
          </ButtonLink>
        }
      >
        <SearchField
          label="Знайти подію"
          placeholder="Назва події"
          value={q}
          onChange={(value) => {
            set('q', value);
          }}
        />
      </Masthead>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div role="group" aria-label="Які події показати" className="segmented flex flex-wrap">
          {TABS.filter(
            (entry) => signedIn || (entry.id !== 'mine' && entry.id !== 'favourite'),
          ).map((entry) => (
            <button
              key={entry.id}
              type="button"
              aria-pressed={tab === entry.id}
              onClick={() => {
                set('show', entry.id === 'upcoming' ? '' : entry.id);
              }}
            >
              {entry.label}
            </button>
          ))}
        </div>
        <SelectField
          label="Тип"
          className="w-full sm:w-56"
          value={type}
          onChange={(event) => {
            set('type', event.target.value);
          }}
        >
          <option value="">Усі типи</option>
          {Object.entries(TYPE_LABELS).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </SelectField>
      </div>
      <Listing
        query={events}
        className={EVENT_GRID}
        empty={
          q || type ? (
            <Empty title="Нічого не знайшли">
              <p>Спробуйте іншу назву або тип.</p>
            </Empty>
          ) : (
            <Empty title={tab === 'mine' ? 'У вас ще немає подій' : 'Тут поки порожньо'}>
              <p>Створіть першу подію: спочатку як чернетку.</p>
            </Empty>
          )
        }
      >
        {(event) => <EventCard key={event.id} event={event} />}
      </Listing>
    </div>
  );
}
