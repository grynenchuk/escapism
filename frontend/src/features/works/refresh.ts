import type { QueryClient } from '@tanstack/react-query';

/** An author changed a work: its page, the window over a list and its chapters must not show the old text. */
export const refreshReading = (client: QueryClient) =>
  Promise.all([['work'], ['chapter']].map((queryKey) => client.invalidateQueries({ queryKey })));
