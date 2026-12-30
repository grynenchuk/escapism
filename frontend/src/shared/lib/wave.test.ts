import { expect, it } from 'vitest';

import { waveOf } from './wave';

it('draws a recording by its loudest moments, against the loudest of all', () => {
  expect(waveOf([])).toBe('0'.repeat(48));
  const wave = waveOf(Array.from({ length: 480 }, (_, at) => (at < 240 ? 0.1 : -0.2)));
  expect(wave).toBe('5'.repeat(24) + '9'.repeat(24));
  // A recording shorter than the drawing is stretched over it.
  expect(waveOf([1, 0])).toBe('9'.repeat(24) + '0'.repeat(24));
});
