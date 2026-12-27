import '@/pages/reader/reader.css';

import { TopList, useTopAuthors } from '@/features/authors/TopAuthors';
import { ErrorState } from '@/shared/components/ErrorState';
import { Empty } from '@/shared/components/Listing';
import { Skeleton } from '@/shared/components/Loader';
import { Masthead } from '@/shared/components/Masthead';

/** The hundred authors whose works readers like most. */
export function TopAuthorsPage() {
  const top = useTopAuthors(100);
  return (
    <div className="ta-page">
      <title>Топ 100 авторів — Escapism</title>
      <Masthead
        kicker="Автори"
        title="Топ 100 авторів"
        lead="За вподобаннями творів від читачів. Коли їх порівну, вище той, у кого більше підписників."
      />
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
    </div>
  );
}
