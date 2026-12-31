import { Plus } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';

import { useSearchReport } from '@/features/tracking/useSearchReport';
import { useMe } from '@/features/auth/session';
import { useEvents } from '@/features/events/api';
import { EVENT_GRID, EventCard } from '@/features/events/EventCard';
import { HighlightStrip } from '@/features/events/HighlightStrip';
import { TYPE_LABELS } from '@/features/events/labels';
import type { EventType, Phase } from '@/features/events/types';
import { ButtonLink } from '@/shared/components/Button';
import { SelectField } from '@/shared/components/Field';
import { Guide, type GuideItem } from '@/shared/components/Guide';
import { Empty, Listing } from '@/shared/components/Listing';
import { Masthead } from '@/shared/components/Masthead';
import { SearchField } from '@/shared/components/SearchField';
import { searchTerm } from '@/shared/lib/search';
import { EVENTS_TITLE } from '@/shared/seo/titles';

const TABS: { id: Phase | 'all' | 'mine' | 'favourite'; label: string }[] = [
  { id: 'upcoming', label: 'Попереду' },
  { id: 'live', label: 'Тривають' },
  { id: 'completed', label: 'Минулі' },
  { id: 'all', label: 'Усі' },
  { id: 'mine', label: 'Мої' },
  { id: 'favourite', label: 'Обране' },
];

const GUIDE: GuideItem[] = [
  {
    title: 'Як потрапити',
    text: 'Відкрий подію й натисни кнопку запису. Десь місце твоє одразу, десь заявку схвалює організатор або потрібне запрошення. Коли місць немає, стаєш у чергу.',
  },
  {
    title: 'Для кого події',
    text: (
      <>
        Є відкриті для всієї платформи, а є лише для учасників{' '}
        <Link to="/community">спільноти</Link>. Подію спільноти створюють її власник та
        адміністратори.
      </>
    ),
  },
  {
    title: 'Команда і журі',
    text: 'Людей у команду, зокрема в журі, запрошує організатор на сторінці події. Подати заявку в журі самому поки не можна, а оцінювання робіт ще в розробці.',
  },
  {
    title: 'Де голосувати за вірші',
    text: (
      <>
        Голосування проходить у розділі <Link to="/contests?show=voting">«Конкурси»</Link>, а не в
        подіях.
      </>
    ),
  },
];

export function EventsPage() {
  const signedIn = Boolean(useMe().data);
  // The filters live in the address, so a list can be shared and "back" returns to it.
  const [params, setParams] = useSearchParams();
  const typed = params.get('q') ?? '';
  const q = searchTerm(typed);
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
    ...(q ? { q } : {}),
    ...(type ? { type: type as EventType } : {}),
    ...(tab === 'mine'
      ? { mine: true }
      : tab === 'favourite'
        ? { mine: 'favourite' as const }
        : tab === 'all'
          ? {}
          : { phase: tab }),
  });

  useSearchReport(
    'events',
    q,
    type ? undefined : events.data?.pages[0] && events.data.pages[0].total > 0,
  );
  return (
    <div className="mx-auto grid w-full max-w-(--page-wide) min-w-0 gap-6">
      <title>{EVENTS_TITLE}</title>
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
          value={typed}
          onChange={(value) => {
            set('q', value);
          }}
        />
      </Masthead>
      <HighlightStrip />
      <Guide items={GUIDE} />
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
