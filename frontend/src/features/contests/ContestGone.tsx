import { ApiError } from '@/shared/api/errors';
import { ButtonLink } from '@/shared/components/Button';
import { ErrorState } from '@/shared/components/ErrorState';
import { Empty } from '@/shared/components/Listing';

/** A contest that could not be opened: either it is not there, or the request failed. */
export function ContestGone({ error, onRetry }: { error: Error; onRetry: () => void }) {
  if (error instanceof ApiError && error.status === 404)
    return (
      <Empty title="Такого конкурсу немає">
        <p>Можливо, його видалили.</p>
        <ButtonLink to="/contests" look="secondary">
          До конкурсів
        </ButtonLink>
      </Empty>
    );
  return (
    <ErrorState
      title="Конкурс не завантажився"
      text={error.message}
      onRetry={onRetry}
      back={{ to: '/contests', label: 'До конкурсів' }}
    />
  );
}
