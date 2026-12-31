import './align.css';

import type { components } from '@/shared/api/schema';

export type Align = components['schemas']['WorkDraft']['align'];

export const ALIGNS: [Align, string][] = [
  ['', 'Звичайно'],
  ['left', 'Зліва'],
  ['center', 'По центру'],
  ['right', 'Справа'],
];

/** The class that sets a text as its author chose; nothing when they did not. */
export const alignClass = (align: Align | undefined) => (align ? `al-${align}` : '');
