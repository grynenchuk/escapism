import { render } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

import { Emblem } from './Emblem';
import { EMBLEMS } from './emblems';
import { CUT_ICONS } from './icons';

test('every glyph the server allows has an emblem, so no emoji is ever shown', () => {
  const designs = readFileSync('../backend/app/modules/shop/designs.py', 'utf8');
  const list = /Glyph = Literal\[([\s\S]*?)\]/.exec(designs)?.[1] ?? '';
  const glyphs = [...list.matchAll(/"(.+?)"/g)].map((match) => match[1]);
  expect(glyphs.length).toBeGreaterThan(20);
  expect(glyphs.filter((glyph) => !EMBLEMS[glyph ?? ''])).toEqual([]);
  expect(Object.values(CUT_ICONS).filter((glyph) => !EMBLEMS[glyph])).toEqual([]);
});

test('an emblem is drawn, not written', () => {
  const { container } = render(<Emblem glyph="🦊" colours={['#ff512f', '#f09819']} premium />);
  expect(container.querySelector('svg')).not.toBeNull();
  expect(container.textContent).toBe('');
});
