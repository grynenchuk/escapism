import type { Duel } from './api';

/** What still goes on, in the order it asks for attention: first what waits for a vote. */
const LIVE: Partial<Record<Duel['phase'], number>> = { voting: 0, writing: 1, pending: 2 };

export function liveDuels(duels: Duel[]): Duel[] {
  return duels
    .filter((duel) => LIVE[duel.phase] !== undefined)
    .sort((one, two) => (LIVE[one.phase] ?? 0) - (LIVE[two.phase] ?? 0));
}

export function closedDuels(duels: Duel[]): Duel[] {
  return duels.filter((duel) => LIVE[duel.phase] === undefined);
}
