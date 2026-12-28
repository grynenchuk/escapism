import '@/pages/reader/reader.css';

import { TopWorks, WeekAuthors } from '@/features/authors/Rankings';
import { TopList, useTopAuthors } from '@/features/authors/TopAuthors';
import { ErrorState } from '@/shared/components/ErrorState';
import { Empty } from '@/shared/components/Listing';
import { Skeleton } from '@/shared/components/Loader';
import { Masthead } from '@/shared/components/Masthead';
import { Tabs } from '@/shared/components/Tabs';

/** The rankings: the hundred most liked authors, every work, and the authors of the week. */
export function TopAuthorsPage() {
  return (
    <div className="ta-page">
      <title>Топ 100 авторів — Escapism</title>
      <Masthead
        kicker="Автори"
        title="Топ 100 авторів"
        lead="Автори й твори за вподобаннями читачів, а також усі, кого визнавали автором тижня."
      />
      <Tabs
        label="Рейтинги"
        tabs={[
          { id: 'authors', label: 'Автори', content: <Authors /> },
          { id: 'works', label: 'Твори', content: <TopWorks /> },
          { id: 'week', label: 'Автори тижня', content: <WeekAuthors /> },
        ]}
      />
    </div>
  );
}

function Authors() {
  const top = useTopAuthors(100);
  return (
    <>
      {top.isPending ? (
        <Skeleton variant="row" count={8} label="Рахуємо вподобання…" />
      ) : top.isError ? (
        <ErrorState compact title="Топ не завантажився" onRetry={() => void top.refetch()} />
      ) : top.data.length ? (
        <TopList authors={top.data} follow />
      ) : (
        <Empty title="Топ ще порожній">
          <p>Тут зʼявляться автори, щойно вийдуть їхні перші твори.</p>
        </Empty>
      )}
    </>
  );
}
