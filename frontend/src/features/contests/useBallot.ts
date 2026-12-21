import { useState } from 'react';

import { useVote } from './api';
import type { Contest, Entry } from './types';

/** The ranked ballot being filled in. A poem holds one place, and a place holds one poem. */
export function useBallot(contest: Contest, list: Entry[], signedIn: boolean) {
  const vote = useVote(contest.slug);
  const [choice, setChoice] = useState<(string | null)[]>([null, null, null]);
  const [confirming, setConfirming] = useState(false);

  const others = list.filter((item) => !item.mine && item.status === 'active');
  const needed = Math.min(3, others.length);
  const chosen = choice.slice(0, needed);

  return {
    open:
      contest.status === 'published' &&
      contest.phase === 'voting' &&
      signedIn &&
      !contest.my_ballot &&
      needed > 0,
    needed,
    chosen,
    picked: chosen.filter(Boolean).length,
    confirming,
    setConfirming,
    busy: vote.isPending,
    error: vote.error,
    place: (id: string, at: number) => {
      setConfirming(false);
      vote.reset();
      setChoice((current) =>
        current.map((held, index) =>
          index === at ? (held === id ? null : id) : held === id ? null : held,
        ),
      );
    },
    send: () => {
      const [first, second = null, third = null] = chosen;
      if (first) vote.mutate({ first, second, third });
    },
  };
}

export type BallotDraft = ReturnType<typeof useBallot>;
