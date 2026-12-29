import { useQuery } from '@tanstack/react-query';

import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';

export type Decor = components['schemas']['Decor'];

export const DECOR = ['decor'];

/** What the site is dressed in. While it is unknown, or cannot be read, the site is simply undressed. */
export function useDecor() {
  return useQuery({ queryKey: DECOR, queryFn: () => unwrap(api.GET('/api/v1/decor')) });
}
