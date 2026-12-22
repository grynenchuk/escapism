import './popups.css';

import { CircleHelp, Info, PencilLine, TriangleAlert } from 'lucide-react';
import {
  type KeyboardEvent,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { useLocation } from 'react-router';

import { Button } from '@/shared/components/Button';
import { TextField } from '@/shared/components/TextField';

import { answer, dismissAll, onEmpty, type Popup, reset, snapshot, subscribe } from './popups';

const FOCUSABLE = 'button:not(:disabled), input:not(:disabled), [href]';

/** Shows the windows asked for through popups.ts. Mounted once, at the root of the layout. */
export function PopupHost() {
  const { popup, open } = useSyncExternalStore(subscribe, snapshot);
  const { pathname, search } = useLocation();
  const place = `${pathname}${search}`;
  const before = useRef(place);

  useEffect(() => reset, []);

  // A question about one page must not be answered on another (the Back button leaves it open).
  useEffect(() => {
    if (before.current !== place) dismissAll();
    before.current = place;
  }, [place]);

  return popup ? <PopupWindow popup={popup} open={open} /> : null;
}

/*
 * Built on <dialog>: it lies above everything, other dialogs included, and the page behind is inert.
 */
function PopupWindow({ popup, open }: { popup: Popup; open: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const pressedOutside = useRef(false);
  const titleId = useId();
  const messageId = useId();
  const danger = popup.kind === 'confirm' && popup.danger === true;

  const close = () => {
    const dialog = ref.current;
    if (!dialog?.open) return;
    // Older engines (and jsdom) may lack the methods; the open attribute still shows the window.
    if (typeof dialog.close === 'function') dialog.close();
    else dialog.removeAttribute('open');
  };

  useEffect(() => {
    onEmpty(close);
  });

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (!open) {
      close();
      return;
    }
    if (!dialog.open) {
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
    }
    dialog.querySelector<HTMLElement>('[data-first]')?.focus();
  }, [open, popup.id]);

  const dismiss = () => {
    answer(popup.id, null);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDialogElement>) => {
    // Keys pressed here are not for the page behind (its Escape and shortcuts listen on the window).
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      dismiss();
      return;
    }
    if (event.key !== 'Tab') return;
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const from = items.indexOf(document.activeElement as HTMLElement);
    const to = (from + (event.shiftKey ? -1 : 1) + items.length) % items.length;
    event.preventDefault();
    items[to]?.focus();
  };

  const Icon = danger
    ? TriangleAlert
    : popup.kind === 'text'
      ? PencilLine
      : popup.kind === 'message'
        ? Info
        : CircleHelp;

  return (
    // The keyboard handler serves the controls inside; a click on the backdrop repeats Escape.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <dialog
      ref={ref}
      className={`popup ${danger ? 'is-danger' : ''}`}
      role={danger || popup.kind === 'message' ? 'alertdialog' : 'dialog'}
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={popup.message ? messageId : undefined}
      onKeyDown={onKeyDown}
      onPointerDown={(event) => {
        pressedOutside.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        // Typed text is not thrown away by a stray click.
        if (popup.kind === 'text' || !pressedOutside.current) return;
        if (event.target === event.currentTarget) dismiss();
      }}
      // The phone's Back gesture asks to close the dialog this way.
      onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}
    >
      <PopupForm
        key={popup.id}
        popup={popup}
        icon={<Icon aria-hidden="true" size={22} />}
        titleId={titleId}
        messageId={messageId}
        onDismiss={dismiss}
      />
    </dialog>
  );
}

function PopupForm({
  popup,
  icon,
  titleId,
  messageId,
  onDismiss,
}: {
  popup: Popup;
  icon: React.ReactNode;
  titleId: string;
  messageId: string;
  onDismiss: () => void;
}) {
  const [text, setText] = useState(popup.kind === 'text' ? (popup.initial ?? '') : '');
  const empty = popup.kind === 'text' && popup.required === true && !text.trim();
  const safeFirst = popup.kind === 'confirm' && popup.danger === true;

  return (
    <form
      className="popup-body"
      onSubmit={(event) => {
        event.preventDefault();
        // The window may sit inside a form of the page in the React tree.
        event.stopPropagation();
        if (!empty) answer(popup.id, text);
      }}
    >
      <span className="popup-mark">{icon}</span>
      <h2 id={titleId} className="popup-title">
        {popup.title}
      </h2>
      {popup.message ? (
        <p id={messageId} className="popup-message">
          {popup.message}
        </p>
      ) : null}
      {popup.kind === 'text' ? (
        <TextField
          className="popup-field"
          label={popup.label}
          value={text}
          placeholder={popup.placeholder}
          maxLength={popup.maxLength}
          autoComplete="off"
          data-first
          onChange={(event) => {
            setText(event.target.value);
          }}
        />
      ) : null}
      <div className="popup-actions">
        {popup.kind === 'message' ? null : (
          <Button look="secondary" data-first={safeFirst || undefined} onClick={onDismiss}>
            {popup.cancelLabel ?? 'Скасувати'}
          </Button>
        )}
        <Button
          type="submit"
          disabled={empty}
          data-first={(popup.kind !== 'text' && !safeFirst) || undefined}
        >
          {popup.confirmLabel ?? (popup.kind === 'message' ? 'Зрозуміло' : 'Гаразд')}
        </Button>
      </div>
    </form>
  );
}
