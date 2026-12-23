import { describe, expect, it } from 'vitest';

import { thrown } from './WheelPage';

/** The speed the wheel starts with, given that its curve starts three times steeper than average. */
const start = (from: number, to: number, ms: number) => (3 * (to - from)) / ms;

describe('a wheel thrown by hand', () => {
  it('leaves the hand at the speed the hand had', () => {
    for (const speed of [0.3, 0.8, 1.5, 3, -0.3, -2]) {
      const { to, ms } = thrown(70, 200, speed);
      expect(start(70, to, ms)).toBeCloseTo(speed, 1);
    }
  });

  it('runs further the harder it is pushed, up to a limit', () => {
    const way = (speed: number) => Math.abs(thrown(0, 100, speed).to);
    expect(way(0.2)).toBeLessThan(way(1));
    expect(way(1)).toBeLessThan(way(3));
    expect(way(40)).toBe(way(5));
    expect(way(0.2)).toBeLessThanOrEqual(460);
  });

  it('always stops where the server decided', () => {
    for (const speed of [0, 0.15, 0.7, 2.2, 9, -0.15, -4]) {
      for (const target of [0, 45, 359]) {
        const { to } = thrown(-130, target, speed);
        expect((((to - target) % 360) + 360) % 360).toBeCloseTo(0);
      }
    }
  });
});
