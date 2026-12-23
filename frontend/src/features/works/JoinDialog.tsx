import '@/pages/reader/feed.css';
import './join-dialog.css';

import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router';

/** Asks a guest to join. `why` finishes "Зареєструйся, щоб …"; without it the window is closed. */
export function JoinDialog({ why, onClose }: { why: string | null; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const location = useLocation();
  const next = new URLSearchParams({ next: `${location.pathname}${location.search}` }).toString();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (why && !dialog.open) dialog.showModal();
    if (!why && dialog.open) dialog.close();
  }, [why]);
  return (
    // Esc closes it natively; the click only adds closing by the backdrop for pointer users.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <dialog
      ref={ref}
      className="wk-join"
      aria-labelledby="join-title"
      onClose={onClose}
      onClick={(event) => {
        // A click on the backdrop lands on the dialog itself.
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <button type="button" className="wk-join-close" aria-label="Закрити" onClick={onClose}>
        <X aria-hidden="true" size={18} />
      </button>
      <h2 id="join-title">Зареєструйся, щоб {why}</h2>
      <p>
        Читати можна й так. Профіль потрібен, щоб твої вподобання, полиця й коментарі не губились.
      </p>
      <div className="wk-join-actions">
        <Link to={`/register?${next}`} className="feed-pill">
          Зареєструватися
        </Link>
        <Link to={`/sign-in?${next}`} className="feed-ghost">
          Увійти
        </Link>
      </div>
    </dialog>
  );
}
