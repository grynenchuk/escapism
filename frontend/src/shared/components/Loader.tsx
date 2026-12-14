import './loader.css';

/**
 * The one loader of Escapism: an open book whose pages turn while the label is written in.
 * Use it for a whole page or panel; for lists, use Skeleton so the layout does not jump.
 */
export function Loader({
  label = 'Завантажуємо…',
  full = false,
}: {
  label?: string;
  full?: boolean;
}) {
  return (
    <div role="status" className={`loader ${full ? 'loader-full' : ''}`}>
      <span aria-hidden="true" className="loader-book">
        <span className="loader-spine" />
        <span className="loader-page" />
        <span className="loader-page" />
        <span className="loader-page" />
      </span>
      <span className="loader-label">{label}</span>
    </div>
  );
}

/** Placeholder cards in the shape of what is coming. */
export function Skeleton({
  count = 3,
  variant = 'card',
  label = 'Завантажуємо…',
}: {
  count?: number;
  variant?: 'card' | 'line';
  label?: string;
}) {
  return (
    <div role="status" aria-label={label} className={`skeleton skeleton-${variant}`}>
      {Array.from({ length: count }, (_, at) => (
        <span key={at} className="skeleton-item" style={{ animationDelay: `${String(at * 90)}ms` }}>
          {variant === 'card' ? (
            <>
              <span className="skeleton-bar skeleton-short" />
              <span className="skeleton-bar skeleton-title" />
              <span className="skeleton-bar" />
              <span className="skeleton-bar skeleton-mid" />
            </>
          ) : (
            <span className="skeleton-bar" />
          )}
        </span>
      ))}
    </div>
  );
}
