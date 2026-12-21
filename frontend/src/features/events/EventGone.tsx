import { ApiError } from '@/shared/api/errors';
import { ButtonLink } from '@/shared/components/Button';
import { ErrorState } from '@/shared/components/ErrorState';
import { Empty } from '@/shared/components/Listing';

/** An event that could not be opened: either it is not there, or the request failed. */
export function EventGone({ error, onRetry }: { error: Error; onRetry: () => void }) {
  if (error instanceof ApiError && error.status === 404)
    return (
      <Empty title="Такої події немає">
        <p>Можливо, її видалили або вона не для всіх.</p>
        <ButtonLink to="/events" look="secondary">
          До подій
        </ButtonLink>
      </Empty>
    );
  return (
    <ErrorState
      title="Подія не завантажилась"
      text={error.message}
      onRetry={onRetry}
      back={{ to: '/events', label: 'До подій' }}
    />
  );
}
