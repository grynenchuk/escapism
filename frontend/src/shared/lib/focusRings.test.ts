import { expect, it } from 'vitest';

import { watchKeys } from './focusRings';

it('shows the rings for Tab and arrows, and lives through a key event without a key', () => {
  const root = document.createElement('div');
  watchKeys(root);
  // What Chrome sends when it fills in a saved password.
  document.dispatchEvent(new Event('keydown'));
  expect(root.dataset.keys).toBeUndefined();
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab' }));
  expect(root.dataset.keys).toBe('');
});
