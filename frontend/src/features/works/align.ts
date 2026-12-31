import './align.css';

import type { components } from '@/shared/api/schema';

export type Align = components['schemas']['WorkDraft']['align'];

export const ALIGNS: [Align, string][] = [
  ['', 'Звичайно'],
  ['left', 'Зліва'],
  ['center', 'По центру'],
  ['right', 'Справа'],
];

/** The classes that set a text as its author chose: its block and the lines in it. */
export const alignClass = (block: Align | undefined, lines: Align | undefined) =>
  [block ? `al-${block}` : '', lines ? `ln-${lines}` : ''].filter(Boolean).join(' ');
