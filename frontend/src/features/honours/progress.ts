import type { Achievement } from './types';

type Step = Achievement['progress'][number];

/** An achievement to show, with every step of its ladder when it is one of several. */
export interface Rung {
  item: Achievement;
  ladder: Achievement[];
}

/**
 * Achievements about one number (10, 50, 100 poems) are steps of one ladder. It takes one place: the
 * next step, or the highest one when all are earned. The rest stand alone, in their own order.
 */
export function climb(items: Achievement[]): Rung[] {
  const ladders = new Map<string, Achievement[]>();
  for (const item of items) {
    const key = item.series ?? item.id;
    ladders.set(key, [...(ladders.get(key) ?? []), item]);
  }
  return [...ladders.values()].flatMap((steps) => {
    const ladder = [...steps].sort((a, b) => (a.goal ?? 0) - (b.goal ?? 0));
    const item = ladder.find((step) => !step.earned_at) ?? ladder.at(-1);
    return item ? [{ item, ladder }] : [];
  });
}

/** How far along: every condition weighs the same, and none counts beyond its own goal. */
export function percentOf(steps: Step[]): number {
  if (!steps.length) return 0;
  const done = steps.reduce((sum, step) => sum + Math.min(step.value / step.threshold, 1), 0);
  return Math.floor((done / steps.length) * 100);
}
