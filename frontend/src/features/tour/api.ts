import { useMutation, useQueryClient } from '@tanstack/react-query';

import { ME } from '@/features/auth/session';
import { api, unwrap } from '@/shared/api/client';

/** Ends the tour, so that it is not offered again. Walked to the end, it brings Sparks, once. */
export function useEndTour() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (finished: boolean) => unwrap(api.POST('/api/v1/me/tour', { body: { finished } })),
    onSuccess: (me, finished) => {
      client.setQueryData(ME, me);
      if (finished) void client.invalidateQueries({ queryKey: ['wallet'] });
    },
  });
}
