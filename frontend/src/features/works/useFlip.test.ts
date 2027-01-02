import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useFlip } from './useFlip';

describe('a mark turned over', () => {
  it('counts a tap that came before the page was drawn again', () => {
    const { result } = renderHook(() => useFlip(false));
    expect(result.current()).toBe(true);
    expect(result.current()).toBe(false);
  });

  it('follows what is shown: a refused like and another story', () => {
    const { result, rerender } = renderHook(({ on, of }) => useFlip(on, of), {
      initialProps: { on: false, of: 'one' },
    });
    expect(result.current()).toBe(true);
    rerender({ on: true, of: 'one' });
    rerender({ on: false, of: 'one' });
    expect(result.current()).toBe(true);
    rerender({ on: false, of: 'two' });
    expect(result.current()).toBe(true);
  });
});
