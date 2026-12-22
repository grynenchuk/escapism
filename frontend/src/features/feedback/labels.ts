import type { components } from '@/shared/api/schema';

type Schemas = components['schemas'];
export type ComplaintReason = Schemas['ComplaintReason'];
export type ComplaintStatus = Schemas['ComplaintStatus'];
export type SuggestionCategory = Schemas['SuggestionCategory'];
export type SuggestionStatus = Schemas['SuggestionStatus'];

export const REASONS: Record<ComplaintReason, string> = {
  spam: 'Спам або реклама',
  abuse: 'Образи чи цькування',
  hate: 'Мова ворожнечі',
  plagiarism: 'Плагіат або чужий твір',
  adult: 'Відвертий вміст без позначки',
  illegal: 'Порушення закону',
  other: 'Інше',
};

export const COMPLAINT_STATUSES: Record<ComplaintStatus, string> = {
  new: 'Чекає на розгляд',
  reviewing: 'Розглядаємо',
  resolved: 'Вжито заходів',
  rejected: 'Порушень не знайдено',
};

export const CATEGORIES: Record<SuggestionCategory, string> = {
  feature: 'Нова можливість',
  content: 'Тексти й добірки',
  problem: 'Щось незручно чи зламано',
  event: 'Подія або конкурс',
  other: 'Інше',
};

export const SUGGESTION_STATUSES: Record<SuggestionStatus, string> = {
  new: 'Чекає на розгляд',
  reviewing: 'Розглядаємо',
  accepted: 'Прийнято',
  declined: 'Відхилено',
  done: 'Зроблено',
};

export const day = (value: string) =>
  new Date(value).toLocaleDateString('uk-UA', { dateStyle: 'medium' });
