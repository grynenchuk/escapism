import { describe, expect, it } from 'vitest';

import { thrown } from './WheelPage';

describe('a wheel thrown by hand', () => {
  it('runs further and longer the harder it is pushed, within limits', () => {
    const soft = thrown(0.1);
    const hard = thrown(1.5);
    expect(hard.turns).toBeGreaterThan(soft.turns);
    expect(hard.ms).toBeGreaterThan(soft.ms);
    expect(thrown(-1.5)).toEqual(hard);
    expect(thrown(40)).toEqual(thrown(2.5));
    expect(thrown(0).turns).toBeGreaterThanOrEqual(3);
  });
});
