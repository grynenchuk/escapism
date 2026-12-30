import { plural } from '@/shared/lib/plural';

/** Stands above the first message that came while the reader was away. */
export function UnreadLine({ total }: { total: number }) {
  return (
    <p className="msg-unread" data-unread-line>
      <span>
        <i aria-hidden="true">❧</i>
        {total} {plural(total, 'непрочитане', 'непрочитані', 'непрочитаних')}
      </span>
    </p>
  );
}
