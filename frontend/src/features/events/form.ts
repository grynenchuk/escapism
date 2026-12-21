import { fromWallTime, localZone, toWallTime } from './time';
import type {
  EventFormat,
  EventInput,
  EventItem,
  EventPrivacy,
  EventType,
  RegistrationMode,
} from './types';

/** The form as typed: numbers, dates and tags stay text until it is sent. */
export interface Draft {
  title: string;
  summary: string;
  description: string;
  category: string;
  tags: string;
  type: EventType;
  privacy: EventPrivacy;
  starts: string;
  ends: string;
  timezone: string;
  format: EventFormat;
  location: string;
  online_url: string;
  capacity: string;
  terms: string;
  price: string;
  community_id: string;
  registration_mode: RegistrationMode;
  opens: string;
  closes: string;
}

export function draftOf(event?: EventItem, community_id = ''): Draft {
  const timezone = event?.timezone ?? localZone();
  return {
    title: event?.title ?? '',
    summary: event?.summary ?? '',
    description: event?.description ?? '',
    category: event?.category ?? '',
    tags: event?.tags.join(', ') ?? '',
    type: event?.type ?? 'meetup',
    privacy: event?.privacy ?? 'public',
    starts: toWallTime(event?.starts_at ?? null, timezone),
    ends: toWallTime(event?.ends_at ?? null, timezone),
    timezone,
    format: event?.format ?? 'offline',
    location: event?.location ?? '',
    online_url: event?.online_url ?? '',
    capacity: event?.capacity ? String(event.capacity) : '',
    terms: event?.terms ?? '',
    price: event?.price_minor ? String(event.price_minor / 100) : '',
    community_id: event?.community_id ?? community_id,
    registration_mode: event?.registration_mode ?? 'open',
    opens: toWallTime(event?.registration_opens_at ?? null, timezone),
    closes: toWallTime(event?.registration_closes_at ?? null, timezone),
  };
}

/** What the browser can tell without asking the server. Keys are the API's field names. */
export function problems(draft: Draft): Partial<Record<string, string>> {
  const found: Partial<Record<string, string>> = {};
  const starts = fromWallTime(draft.starts, draft.timezone);
  const ends = fromWallTime(draft.ends, draft.timezone);
  if (starts && ends && ends <= starts) found['ends_at'] = 'Кінець має бути пізніше за початок.';
  const opens = fromWallTime(draft.opens, draft.timezone);
  const closes = fromWallTime(draft.closes, draft.timezone);
  if (opens && closes && closes <= opens)
    found['registration_closes_at'] = 'Запис має закриватися пізніше, ніж відкривається.';
  if (draft.format !== 'offline' && draft.online_url && !/^https?:\/\//i.test(draft.online_url))
    found['online_url'] = 'Адреса має починатися з http:// або https://.';
  if (draft.privacy === 'community' && !draft.community_id)
    found['privacy'] = 'Обери спільноту або інший доступ.';
  return found;
}

export function inputOf(draft: Draft): EventInput {
  const price = Math.round(Number(draft.price.replace(',', '.')) * 100);
  return {
    title: draft.title,
    summary: draft.summary,
    description: draft.description,
    category: draft.category,
    tags: [...new Set(draft.tags.split(',').map((tag) => tag.trim()))].filter(Boolean),
    type: draft.type,
    privacy: draft.privacy,
    starts_at: fromWallTime(draft.starts, draft.timezone),
    ends_at: fromWallTime(draft.ends, draft.timezone),
    timezone: draft.timezone,
    format: draft.format,
    location: draft.format === 'online' ? '' : draft.location,
    online_url: draft.format === 'offline' ? null : draft.online_url.trim() || null,
    capacity: draft.capacity ? Number(draft.capacity) : null,
    terms: draft.terms,
    price_minor: price > 0 ? price : null,
    currency: 'UAH',
    community_id: draft.community_id || null,
    registration_mode: draft.registration_mode,
    registration_opens_at: fromWallTime(draft.opens, draft.timezone),
    registration_closes_at: fromWallTime(draft.closes, draft.timezone),
  };
}
