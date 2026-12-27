import { X } from 'lucide-react';
import { type ReactNode, useEffect, useRef } from 'react';
import { useLocation } from 'react-router';

// As long as --motion-drawer and, on wide screens, --motion-window: the panel leaves the screen
// before the dialog is really closed.
const DRAWER_CLOSE_MS = 300;
const WINDOW_CLOSE_MS = 160;

interface SystemPanelProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}

/*
 * The one system window of the product: a bottom sheet on phones, a compact panel under the top bar on
 * wide screens. Built on <dialog>, so focus is trapped, Escape closes it and the page behind is inert.
 * Menus, the account panel and future notifications all open in it, so they look and behave alike.
 */
export function SystemPanel({ open, onClose, title, children }: SystemPanelProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const { pathname } = useLocation();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    // Older engines (and jsdom) may lack showModal; the open attribute still shows the panel.
    if (open) {
      dialog.removeAttribute('data-closing');
      if (dialog.open) return;
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
      return;
    }
    if (!dialog.open) return;
    const finish = () => {
      dialog.removeAttribute('data-closing');
      if (typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
    };
    // Not every browser can animate a dialog that is already closed, so it slides out while still open.
    if (
      typeof window.matchMedia !== 'function' ||
      !window.matchMedia('(prefers-reduced-motion: no-preference)').matches
    ) {
      finish();
      return;
    }
    dialog.setAttribute('data-closing', '');
    const wide = window.matchMedia('(min-width: 64rem)').matches;
    const timer = window.setTimeout(finish, wide ? WINDOW_CLOSE_MS : DRAWER_CLOSE_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [open]);

  // A click on the backdrop lands on the dialog itself; Escape is handled by <dialog>.
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const outside = (event: MouseEvent) => {
      if (event.target === dialog) onClose();
    };
    dialog.addEventListener('click', outside);
    return () => {
      dialog.removeEventListener('click', outside);
    };
  }, [onClose]);

  // Following a link inside closes the panel.
  const opened = useRef(pathname);
  useEffect(() => {
    if (opened.current !== pathname) onClose();
    opened.current = pathname;
  }, [pathname, onClose]);

  return (
    <dialog
      ref={ref}
      className="system-panel"
      aria-label={title}
      onClose={onClose}
      // Escape would close at once; going through onClose lets the panel slide out.
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="system-panel-body">
        <span className="system-panel-grip" aria-hidden="true" />
        <header className="system-panel-head">
          <h2>{title}</h2>
          <button
            type="button"
            className="shell-icon-button"
            aria-label="Закрити"
            onClick={onClose}
          >
            <X aria-hidden="true" size={20} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
