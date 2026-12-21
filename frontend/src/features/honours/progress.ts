import type { Achievement } from './types';

type Step = Achievement['progress'][number];

/** How far along: every condition weighs the same, and none counts beyond its own goal. */
export function percentOf(steps: Step[]): number {
  if (!steps.length) return 0;
  const done = steps.reduce((sum, step) => sum + Math.min(step.value / step.threshold, 1), 0);
  return Math.floor((done / steps.length) * 100);
}
