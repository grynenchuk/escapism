import './cover.css';

import type { ReactNode } from 'react';

import { ErrorState } from './ErrorState';
import { TileSkeleton } from './Loader';
import { MoreOnScroll } from './MoreOnScroll';

/** A dashed box that says there is nothing here yet, and what to do about it. */
export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="grid justify-items-center gap-3 rounded-md border border-dashed border-rule px-4 py-8 text-center">
      <p className="font-display text-xl">{title}</p>
      {children ? (
        <div className="grid justify-items-center gap-3 text-quiet">{children}</div>
      ) : null}
    </div>
  );
}

interface Paged<T> {
  data: { pages: { items: T[] }[] } | undefined;
  isPending: boolean;
  isError: boolean;
  error: Error | null;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => unknown;
  refetch: () => unknown;
}

/** Loading, failure, emptiness and "show more" for one paged list, the same everywhere. */
export function Listing<T>({
  query,
  empty,
  className,
  cover = 'aspect-[16/10]',
  children,
}: {
  query: Paged<T>;
  empty: ReactNode;
  className: string;
  /** The size of a card's picture, so that the placeholder is as tall as the card. */
  cover?: string;
  children: (item: T) => ReactNode;
}) {
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  if (query.isPending)
    return (
      <div role="status" aria-label="Завантажуємо…" className={className}>
        {[0, 1, 2].map((at) => (
          <TileSkeleton key={at} cover={cover} />
        ))}
      </div>
    );
  if (query.isError && !items.length)
    return (
      <ErrorState
        compact
        title="Не вдалося завантажити"
        {...(query.error ? { text: query.error.message } : {})}
        onRetry={() => void query.refetch()}
      />
    );
  if (!items.length) return empty;
  return (
    <div className="grid gap-4">
      <ul className={className}>{items.map(children)}</ul>
      {query.hasNextPage ? (
        <MoreOnScroll
          busy={query.isFetchingNextPage}
          failed={query.isError}
          onMore={query.fetchNextPage}
        />
      ) : null}
    </div>
  );
}
