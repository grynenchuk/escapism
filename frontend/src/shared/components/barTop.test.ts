import { expect, it } from 'vitest';

import { barTop } from './FormatBar';

const screen = { ceiling: 0, floor: 500 };
const words = (top: number, bottom: number) => ({ top, bottom, height: bottom - top });

it('lies above the keyboard, and over the words with the menu of the phone where it would cover them', () => {
  expect(barTop(screen, 50, null)).toBe(442);
  expect(barTop(screen, 50, words(200, 220))).toBe(442);
  // The words are right above the keyboard: the bar ends where the menu over them begins.
  expect(barTop(screen, 50, words(420, 440))).toBe(420 - 76 - 50);
  // The words are at the very top and long: the menu is under them, so the bar is not.
  expect(barTop(screen, 50, words(10, 380))).toBe(8);
});
