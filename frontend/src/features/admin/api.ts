import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

/** Everything under one key, so that any change reads the administration's lists again. */
export function useAdminData<T>(key: readonly unknown[], read: () => Promise<T>, enabled = true) {
  return useQuery({
    queryKey: ['admin', ...key],
    queryFn: read,
    enabled,
    // Turning a page or changing the period keeps the old numbers on screen until the new ones come.
    placeholderData: keepPreviousData,
  });
}

export function useAdminChange<T = void>(run: (input: T) => Promise<unknown>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: () => client.invalidateQueries({ queryKey: ['admin'] }),
  });
}
