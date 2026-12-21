import { MapPin, UsersRound } from 'lucide-react';
import { Link } from 'react-router';

import { Cover } from '@/shared/components/Cover';

import { formatPrice, place, TYPE_LABELS } from './labels';
import { dayAndMonth, formatWhen } from './time';
import type { EventItem } from './types';

export const EVENT_GRID = 'grid gap-5 grid-cols-[repeat(auto-fill,minmax(min(100%,19rem),1fr))]';

export function eventState(event: EventItem): string | null {
  if (event.status === 'draft') return 'Чернетка';
  if (event.status === 'cancelled') return 'Скасовано';
  if (event.status === 'archived') return 'В архіві';
  if (event.phase === 'live') return 'Триває';
  if (event.phase === 'completed') return 'Завершилась';
  if (event.my_status === 'going') return 'Ви берете участь';
  if (event.my_status === 'waitlist') return 'Ви в черзі';
  if (event.my_status === 'pending') return 'Заявка на розгляді';
  if (event.my_status === 'invited') return 'Вас запрошено';
  return null;
}

export function EventCard({ event }: { event: EventItem }) {
  const { day, month } = dayAndMonth(event.starts_at, event.timezone);
  const state = eventState(event);
  return (
    <li className="min-w-0">
      <Link to={`/events/${event.slug}`} className="tile">
        <Cover src={event.cover_url} name={event.title} className="aspect-16/10">
          <span className="cover-chip inset-s-3 grid min-w-13 justify-items-center px-2 py-1.5">
            <strong className="font-display text-2xl">{day}</strong>
            <small className="text-xs uppercase">{month}</small>
          </span>
          {state ? (
            <span className="cover-chip inset-e-3 px-2.5 py-1.5 text-xs font-semibold">
              {state}
            </span>
          ) : null}
        </Cover>
        <span className="flex min-w-0 flex-1 flex-col gap-1.5 p-4 wrap-anywhere">
          <span className="text-xs font-semibold tracking-wider text-margin uppercase">
            {TYPE_LABELS[event.type]} · {formatPrice(event.price_minor, event.currency)}
          </span>
          <strong className="font-display text-xl leading-tight font-semibold">
            {event.title}
          </strong>
          <span className="text-sm text-quiet">
            {formatWhen(event.starts_at, event.ends_at, event.timezone)}
          </span>
          <span className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-rule pt-3 text-sm text-quiet">
            <span className="flex items-center gap-1">
              <MapPin aria-hidden="true" size={14} />
              {place(event)}
            </span>
            <span className="ms-auto flex items-center gap-1">
              <UsersRound aria-hidden="true" size={14} />
              <span className="sr-only">Учасників: </span>
              {event.participants_count}
              {event.capacity ? ` з ${String(event.capacity)}` : ''}
            </span>
          </span>
        </span>
      </Link>
    </li>
  );
}
