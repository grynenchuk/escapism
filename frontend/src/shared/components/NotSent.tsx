import './not-sent.css';

import type { Outgoing } from '@/shared/api/outgoing';

/** Under words that did not reach the server: what happened, and what can be done about it. */
export function NotSent({ item }: { item: Outgoing<unknown> }) {
  if (!item.failed) return null;
  return (
    <p className="not-sent" role="alert">
      <span>Не надіслано. {item.error?.message}</span>
      <button type="button" onClick={item.retry}>
        Повторити
      </button>
      <button type="button" onClick={item.discard}>
        Прибрати
      </button>
    </p>
  );
}
