import { describe, expect, it } from 'vitest';

import { isShortcut } from './shortcut';

const press = (key: string, code: string, ctrlKey = true) => ({
  key,
  code,
  ctrlKey,
  metaKey: false,
  altKey: false,
});

describe('isShortcut', () => {
  it('works on Latin and Ukrainian layouts', () => {
    expect(isShortcut(press('s', 'KeyS'), 's')).toBe(true);
    expect(isShortcut(press('і', 'KeyS'), 's')).toBe(true);
    expect(isShortcut(press('o', 'KeyS'), 's')).toBe(false);
    expect(isShortcut(press('і', 'KeyS', false), 's')).toBe(false);
  });
});
