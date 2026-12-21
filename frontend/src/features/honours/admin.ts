import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api, unwrap } from '@/shared/api/client';

/** Any change may move achievements, titles and certificates, so all admin lists are read again. */
export function useAdminAction<T>(run: (input: T) => Promise<unknown>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: () => client.invalidateQueries({ queryKey: ['honours-admin'] }),
  });
}

export const useMetrics = () =>
  useQuery({
    queryKey: ['honours-admin', 'metrics'],
    queryFn: () => unwrap(api.GET('/api/v1/admin/metrics')),
  });

/** People often paste the name with its @. */
export const slugOf = (value: string) => value.trim().replace(/^@/, '');
