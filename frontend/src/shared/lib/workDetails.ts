import type { components } from '@/shared/api/schema';

export type Edition = components['schemas']['Edition'];
export type FeedbackWanted = components['schemas']['WorkDraft']['feedback_wanted'];

/** What the author is asked, and what readers then see. */
export const FEEDBACK: { id: Exclude<FeedbackWanted, ''>; ask: string; tell: string }[] = [
  { id: 'critique', ask: 'Конструктивну критику', tell: 'Автор просить конструктивну критику' },
  { id: 'support', ask: 'Підтримку й мотивацію', tell: 'Автор просить підтримку та мотивацію' },
  { id: 'ideas', ask: 'Нові ідеї', tell: 'Автор хоче нових ідей' },
  { id: 'inspiration', ask: 'Натхнення', tell: 'Автор шукає натхнення' },
];

export const PUBLICATION_MODES: { id: Edition['publication_mode']; label: string }[] = [
  { id: 'online', label: 'Рукопис на Escapism' },
  { id: 'external', label: 'Видана книжка' },
  { id: 'both', label: 'Видана книжка й текст тут' },
];
