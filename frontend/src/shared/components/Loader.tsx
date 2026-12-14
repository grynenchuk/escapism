import './loader.css';

/**
 * The one loader of Escapism: an open book, a quill writing three lines on the right page,
 * then the page turns and the writing starts again on a clean sheet.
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
        <span className="loader-page loader-left">
          <svg viewBox="0 0 60 70" className="loader-lines loader-lines-done">
            <path d="M10 22h40M10 32h36M10 42h40M10 52h24" />
          </svg>
        </span>
        <span className="loader-page loader-right">
          <svg viewBox="0 0 60 70" className="loader-lines">
            <path
              className="loader-line loader-line-1"
              pathLength="1"
              d="M10 22 q10 -2 20 0 t20 0"
            />
            <path className="loader-line loader-line-2" pathLength="1" d="M10 34 q9 2 18 0 t18 0" />
            <path
              className="loader-line loader-line-3"
              pathLength="1"
              d="M10 46 q8 -2 14 0 t12 0"
            />
          </svg>
        </span>
        <span className="loader-page loader-turn" />
        <span className="loader-spine" />
        <svg viewBox="0 0 40 40" className="loader-quill">
          <path
            className="loader-feather"
            d="M4 36 C10 26 18 12 36 4 C34 14 26 26 12 32 C10 33 7 34 4 36 Z"
          />
          <path className="loader-shaft" d="M4 36 L28 12" />
        </svg>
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
