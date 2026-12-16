import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router';

import { LiteraryTinder } from '@/features/discovery/LiteraryTinder';
import { ErrorState } from '@/shared/components/ErrorState';
import { Skeleton } from '@/shared/components/Loader';
import { api, unwrap } from '@/shared/api/client';
import { useBack } from '@/shared/lib/useBack';

/*
 * The literary Tinder gets its own page: on the home page it sat at the very bottom and was easy to
 * miss. It is opened from the menu ("Відкриття") and from the card on the home page.
 */

export function DiscoverPage() {
  const back = useBack('/reader');
  const catalogue = useQuery({
    queryKey: ['catalogue', 'discover'],
    queryFn: () => unwrap(api.GET('/api/v1/works', { params: { query: { limit: 50 } } })),
  });
  const works = catalogue.data?.items ?? [];

  return (
    <div className="discover">
      <Link to="/reader" onClick={back} className="feed-more-link discover-back">
        <ArrowLeft aria-hidden="true" size={14} /> Назад
      </Link>
      {catalogue.isPending ? <Skeleton count={1} label="Тасуємо колоду…" /> : null}
      {catalogue.isError ? (
        <ErrorState
          compact
          title="Колода не завантажилась"
          onRetry={() => void catalogue.refetch()}
        />
      ) : null}
      {catalogue.isSuccess ? <LiteraryTinder works={works} /> : null}
    </div>
  );
}
