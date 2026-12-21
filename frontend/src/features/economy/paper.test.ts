import { describe, expect, it } from 'vitest';

import { applyPaper } from './paper';

describe('applyPaper', () => {
  it('dresses the page and takes the sheet off again', () => {
    const root = document.createElement('html');
    applyPaper(
      { paper: '#efdcb2', ink: '#2a1606', line: '#b98d4f', texture: 'grain', edge: 'burnt' },
      root,
    );
    expect(root.dataset['paper']).toBe('burnt');
    expect(root.style.getPropertyValue('--sheet-ink')).toBe('#2a1606');
    applyPaper(undefined, root);
    expect(root.dataset['paper']).toBeUndefined();
    expect(root.getAttribute('style') ?? '').toBe('');
  });
});
