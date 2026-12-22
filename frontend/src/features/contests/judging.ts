import type { Contest } from './types';

/** Invited judges score the poems. */
export const hasJury = (judging: Contest['judging']) => judging !== 'readers';
/** Readers vote with ballots. */
export const hasBallots = (judging: Contest['judging']) => judging !== 'jury';

export const MIXED_SHARES = 'журі 70% + читачі 30%';
