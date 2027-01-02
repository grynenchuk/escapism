import { useQuery } from '@tanstack/react-query';

import { api, unwrap } from '@/shared/api/client';

import { qualificationName } from './labels';

export function useQualifications(slug: string) {
  return useQuery({
    queryKey: ['qualifications', slug],
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/authors/{slug}/contest-qualifications', { params: { path: { slug } } }),
      ),
  });
}

/** An author's confirmed rights to organise and judge contests, under their name. */
export function QualificationLine({ slug }: { slug: string }) {
  const rows = useQualifications(slug);
  if (!rows.data?.length) return null;
  return <p className="ap-handle">{rows.data.map(qualificationName).join(' · ')}</p>;
}
