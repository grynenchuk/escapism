import './cover.css';

import type { ReactNode } from 'react';

import { Button } from './Button';
import { ErrorState } from './ErrorState';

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
  children,
}: {
  query: Paged<T>;
  empty: ReactNode;
  className: string;
  children: (item: T) => ReactNode;
}) {
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  if (query.isPending)
    return (
      <div role="status" aria-label="Завантажуємо…" className={className}>
        {[0, 1, 2].map((at) => (
          <div key={at} aria-hidden="true" className="tile-skeleton">
            <span className="aspect-[16/10]" />
            <div className="grid gap-2 p-4">
              <span className="block h-3 w-1/3 rounded-sm bg-raised" />
              <span className="block h-6 w-4/5 rounded-sm bg-raised" />
              <span className="block h-3 w-3/5 rounded-sm bg-raised" />
            </div>
          </div>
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
        <Button
          look="secondary"
          className="justify-self-center"
          busy={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
        >
          Показати ще
        </Button>
      ) : null}
    </div>
  );
}
