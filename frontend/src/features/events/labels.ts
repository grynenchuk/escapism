import type {
  EventFormat,
  EventItem,
  EventPrivacy,
  EventType,
  Phase,
  RegistrationMode,
} from './types';

export const TYPE_LABELS: Record<EventType, string> = {
  social: 'Дружня зустріч',
  meetup: 'Мітап',
  competition: 'Конкурс',
  tournament: 'Турнір',
  hackathon: 'Хакатон',
  workshop: 'Майстерня',
  conference: 'Конференція',
  exhibition: 'Виставка',
  educational: 'Навчання',
  community: 'Подія спільноти',
  other: 'Інше',
};

export const FORMAT_LABELS: Record<EventFormat, string> = {
  offline: 'Наживо',
  online: 'Онлайн',
  hybrid: 'Наживо й онлайн',
};

export const PRIVACY_LABELS: Record<EventPrivacy, string> = {
  public: 'Для всіх',
  unlisted: 'Лише за посиланням',
  community: 'Лише для учасників спільноти',
};

export const PHASE_LABELS: Record<Phase, string> = {
  upcoming: 'Попереду',
  live: 'Триває',
  completed: 'Завершилась',
};

export const REGISTRATION_LABELS: Record<RegistrationMode, string> = {
  open: 'Вільна: хто встиг, той бере участь',
  approval: 'Заявки, які ви схвалюєте',
  invite: 'Лише за запрошенням',
};

export function formatPrice(minor: number | null, currency: string): string {
  if (!minor) return 'Безкоштовно';
  return new Intl.NumberFormat('uk-UA', {
    style: 'currency',
    currency: currency || 'UAH',
    minimumFractionDigits: minor % 100 ? 2 : 0,
  }).format(minor / 100);
}

export function place(event: Pick<EventItem, 'format' | 'location'>): string {
  if (event.format === 'online') return 'Онлайн';
  const where = event.location || 'Місце уточнюється';
  return event.format === 'hybrid' ? `${where} та онлайн` : where;
}
