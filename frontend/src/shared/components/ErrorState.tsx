import './error-state.css';

import { ArrowLeft, CloudOff, RotateCcw } from 'lucide-react';
import { Link } from 'react-router';

interface ErrorStateProps {
  title: string;
  /** What the person can do about it, in plain words. */
  text?: string;
  /** Tries the failed request again; without it the button reloads the page. */
  onRetry?: () => void;
  /** A way out, e.g. back to the catalogue. */
  back?: { to: string; label: string };
  /** Smaller, for a failure inside one part of a page. */
  compact?: boolean;
}

/** The one look for "something did not load": an icon, a calm explanation and a way forward. */
export function ErrorState({ title, text, onRetry, back, compact = false }: ErrorStateProps) {
  return (
    <div role="alert" className={`error-state ${compact ? 'error-state-compact' : ''}`}>
      <span className="error-state-icon" aria-hidden="true">
        <CloudOff size={compact ? 22 : 28} />
      </span>
      <h2>{title}</h2>
      <p>
        {text ??
          'Можливо, зв’язок перервався або сервер зараз недоступний. Спробуй ще раз за мить.'}
      </p>
      <div className="error-state-actions">
        <button
          type="button"
          className="error-state-primary"
          onClick={() => {
            if (onRetry) onRetry();
            else window.location.reload();
          }}
        >
          <RotateCcw aria-hidden="true" size={16} /> Спробувати ще раз
        </button>
        {back ? (
          <Link to={back.to} className="error-state-secondary">
            <ArrowLeft aria-hidden="true" size={16} /> {back.label}
          </Link>
        ) : null}
      </div>
    </div>
  );
}
