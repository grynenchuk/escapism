import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api, unwrap } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';

export type Highlight = components['schemas']['HighlightOut'];
export type HighlightKind = components['schemas']['HighlightKind'];
type HighlightInput = components['schemas']['HighlightCreate'];

export const KIND_LABELS: Record<HighlightKind, string> = {
  day: 'Подія дня',
  week: 'Подія тижня',
  month: 'Подія місяця',
  custom: 'Свій період',
};

export const headingOf = (item: Highlight) => item.label || KIND_LABELS[item.kind];

const KEY = ['event-highlights'];

/** What is put forward today. */
export function useHighlights() {
  return useQuery({ queryKey: KEY, queryFn: () => unwrap(api.GET('/api/v1/event-highlights')) });
}

/** The present and coming periods of one event, for those who set them. */
export function useHighlightsOf(slug: string) {
  return useQuery({
    queryKey: [...KEY, slug],
    queryFn: () =>
      unwrap(api.GET('/api/v1/events/{slug}/highlights', { params: { path: { slug } } })),
  });
}

export function useHighlightActions(slug: string) {
  const client = useQueryClient();
  const onSuccess = () => client.invalidateQueries({ queryKey: KEY });
  return {
    add: useMutation({
      mutationFn: (body: HighlightInput) =>
        unwrap(api.POST('/api/v1/events/{slug}/highlights', { params: { path: { slug } }, body })),
      onSuccess,
    }),
    remove: useMutation({
      mutationFn: (highlight_id: string) =>
        unwrap(
          api.DELETE('/api/v1/event-highlights/{highlight_id}', {
            params: { path: { highlight_id } },
          }),
        ),
      onSuccess,
    }),
  };
}

const DAY: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', timeZone: 'UTC' };

/** Dates without hours, read the same in any zone. */
export function periodOf({ starts, ends }: Pick<Highlight, 'starts' | 'ends'>): string {
  const format = new Intl.DateTimeFormat('uk-UA', DAY);
  const from = format.format(new Date(starts));
  return starts === ends ? from : `${from} – ${format.format(new Date(ends))}`;
}
