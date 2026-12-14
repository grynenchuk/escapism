import { X } from 'lucide-react';
import { type ReactNode, useEffect, useRef } from 'react';
import { useLocation } from 'react-router';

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
    if (open && !dialog.open) {
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
    }
    if (!open && dialog.open) {
      if (typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
    }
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
    <dialog ref={ref} className="system-panel" aria-label={title} onClose={onClose}>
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
